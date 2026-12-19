/**
 * Car-like robots (T15.14, T15.19): each starter opens from its /robotics page, compiles, runs
 * in the sandbox and moves as its sketch says (cars.compile.test.ts checks the same headless,
 * more precisely). Needs COMPILER_URL with the Adafruit TCS34725 library, like the other Run
 * tests.
 */
import { expect, test, type Page } from "@playwright/test";

const telemetry = async (page: Page, id: string) =>
  parseFloat(await page.locator(`[data-telemetry="${id}"]`).innerText());

async function openAndRun(page: Page, slug: string, example: string) {
  await page.goto(`/robotics/${slug}`);
  const open = page.getByTestId("open-starter");
  await expect(open).toHaveAttribute("href", `/playground?example=${example}`);
  await open.click();
  await expect(page.locator('[data-part="uno"] wokwi-arduino-uno')).toBeVisible({
    timeout: 30_000,
  });
  await page.getByRole("tab", { name: "Sandbox" }).click();
  await page.getByRole("button", { name: "Run" }).click();
  await expect(page.getByTestId("run-state")).toHaveText("Running", { timeout: 90_000 });
  await expect(page.getByTestId("telemetry")).toBeVisible({ timeout: 30_000 });
}

/** Waits until the simulated time passes `s` seconds. */
const until = (page: Page, s: number) =>
  expect.poll(() => telemetry(page, "time"), { timeout: 180_000 }).toBeGreaterThan(s);

test.describe("car starters drive", () => {
  test.skip(!process.env.COMPILER_URL, "needs COMPILER_URL (the compiler service)");
  test.setTimeout(300_000);

  test("ackermann-car: the figure eight turns left, then right", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await openAndRun(page, "ackermann-car", "robot-ackermann");
    // The left loop (steer +25°): after 2 s the car has turned left (heading up, z negative).
    await until(page, 2);
    expect(await telemetry(page, "heading")).toBeGreaterThan(45);
    expect(await telemetry(page, "z")).toBeLessThan(-0.2);
    // The right loop from 8.2 s: by 10 s it is on the +z side of the start.
    await until(page, 10);
    expect(await telemetry(page, "z")).toBeGreaterThan(0.2);
    expect(await telemetry(page, "yawrate")).toBeLessThan(-10);
    expect(errors).toEqual([]);
  });

  test("lane-keeping: the car follows the lane round the first corner", async ({ page }) => {
    // The lane keeper has no page of its own (it is the A10 car without its colour sensor).
    await page.goto("/playground?example=robot-lane-keeping");
    await expect(page.locator('[data-part="qtr1"]')).toBeVisible({ timeout: 30_000 });
    await page.getByRole("tab", { name: "Sandbox" }).click();
    await page.getByRole("button", { name: "Run" }).click();
    await expect(page.getByTestId("telemetry")).toBeVisible({ timeout: 90_000 });
    // Along the bottom side (z = 1) and round the right-hand corner: by 9 s it heads −z.
    await until(page, 3);
    expect(Math.abs((await telemetry(page, "z")) - 1)).toBeLessThan(0.03);
    await until(page, 9);
    expect(await telemetry(page, "x")).toBeGreaterThan(1.4);
    expect(await telemetry(page, "z")).toBeLessThan(0.5);
  });

  test("traffic-signs-and-lights: the car waits at the red light, then goes", async ({ page }) => {
    await openAndRun(page, "traffic-signs-and-lights", "robot-traffic-lights");
    // The panel refreshes 4 times a second while the run goes faster than real time, so a
    // poll on "time" can overshoot the 4 s green by half a second: read one panel update at
    // once and wait for a frame between 3 and 4 s.
    const snapshot = () =>
      page.getByTestId("telemetry").evaluate((dl) => {
        const v = (id: string) =>
          parseFloat(dl.querySelector(`[data-telemetry="${id}"]`)!.textContent!);
        return { time: v("time"), x: v("x"), speed: v("speed") };
      });
    let red = await snapshot();
    await expect
      .poll(async () => (red = await snapshot()).time, { timeout: 180_000, intervals: [50] })
      .toBeGreaterThan(3);
    // Still red: waiting before its stop line (x 0.25).
    expect(red.time).toBeLessThan(4);
    expect(red.x).toBeLessThan(0.3);
    expect(red.speed).toBeLessThan(0.05);
    // Green at 4 s: it drives on through the crossing.
    await until(page, 8);
    expect(await telemetry(page, "x")).toBeGreaterThan(0.7);
  });

  test("automatic-parking: the car reverses into the space", async ({ page }) => {
    await openAndRun(page, "automatic-parking", "robot-parking");
    await until(page, 12);
    // In the space between x −0.25 and 0.4, beside the curb (z 0.7).
    const x = await telemetry(page, "x"),
      z = await telemetry(page, "z");
    expect(x).toBeGreaterThan(-0.25);
    expect(x).toBeLessThan(0.4);
    expect(z).toBeGreaterThan(0.52);
    expect(Math.abs(await telemetry(page, "heading"))).toBeLessThan(15);
  });

  test("race-car: the ESC arms and the car laps fast", async ({ page }) => {
    await openAndRun(page, "race-car", "robot-race-car");
    await expect.poll(() => telemetry(page, "speed"), { timeout: 180_000 }).toBeGreaterThan(1.5);
  });

  test("car-with-trailer: forward, then reversing", async ({ page }) => {
    await openAndRun(page, "car-with-trailer", "robot-trailer");
    await until(page, 2);
    const x = await telemetry(page, "x");
    expect(x).toBeGreaterThan(0.3);
    await until(page, 5);
    expect(await telemetry(page, "x")).toBeLessThan(x);
  });
});

test("the car robot pages link the course and their starters", async ({ page }) => {
  for (const slug of [
    "ackermann-car",
    "race-car",
    "car-with-trailer",
    "traffic-signs-and-lights",
    "automatic-parking",
  ]) {
    await page.goto(`/robotics/${slug}`);
    await expect(page.getByTestId("open-starter")).toBeVisible();
    await expect(page.getByText("coming in a later release")).toHaveCount(0);
    await expect(page.getByRole("main").locator('a[href="/courses/car-like-steering"]')).toHaveText(
      "Car-like steering and autonomous driving",
    );
  }
});

test.describe("a car lesson", () => {
  test.skip(!process.env.COMPILER_URL, "needs COMPILER_URL (the compiler service)");
  test.setTimeout(300_000);

  test("Check my work grades the parking lesson: start fails, solution passes", async ({
    page,
  }) => {
    await page.goto("/courses/car-like-steering/04-parallel-parking");
    await expect(page.getByRole("heading", { name: "Step 1: Look at the wiring" })).toBeVisible();
    await expect(page.locator('[data-part="sonarSide"]')).toBeVisible({ timeout: 60_000 });
    // Steps without their own checks unlock at once; the last step runs the lesson's checks.
    for (let i = 0; i < 3; i++)
      await page.getByRole("button", { name: "Next", exact: true }).click();
    const result = page.getByTestId("check-result");
    await page.getByRole("button", { name: "Check my work" }).click();
    // The start project stops after the gap: it never reverses into the space.
    await expect(page.getByTestId("check-list")).toContainText("never reached zone", {
      timeout: 240_000,
    });
    // "Load the solution" sits behind the hint.
    await page.getByRole("button", { name: "Show a hint" }).click();
    page.once("dialog", (d) => void d.accept());
    await page.getByRole("button", { name: "Load the solution" }).click();
    await page.getByRole("button", { name: "Check my work" }).click();
    await expect(result).toContainText("All checks passed. Lesson complete!", {
      timeout: 240_000,
    });
    await expect(page.getByTestId("check-list")).toContainText("parked in the space");
  });
});
