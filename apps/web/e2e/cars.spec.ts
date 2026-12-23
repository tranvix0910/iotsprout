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
  // The 2D view: a CI runner without a GPU spends the main thread on WebGL, and the page then
  // answers Playwright's actions tens of seconds late. robot.spec.ts checks the 3D view.
  await page.getByText("Top-down 2D", { exact: true }).click();
  await page.getByRole("button", { name: "Run" }).click();
  await expect(page.getByTestId("run-state")).toHaveText("Running", { timeout: 90_000 });
  await expect(page.getByTestId("telemetry")).toBeVisible({ timeout: 30_000 });
}

/** Waits until the simulated time passes `s` seconds. */
const until = (page: Page, s: number) =>
  expect.poll(() => telemetry(page, "time"), { timeout: 180_000 }).toBeGreaterThan(s);

/**
 * The telemetry at simulated time `s`. The run is deterministic, but a slow machine (CI) can
 * update the live panel seconds late, and a car moves half a metre a second: wait for the run
 * to pass `s`, scrub the timeline back to that frame, read it, then go live again.
 */
async function at(page: Page, s: number) {
  // Past `s`, so the slider's max is past it too: a value above max is clamped to max, which
  // counts as live.
  await until(page, s + 0.5);
  await page.getByTestId("timeline").fill(String(Math.round((s * 1000) / 16) * 16));
  // The panel reads the scrubbed frame on its next 250 ms refresh; a busy page takes longer.
  await expect.poll(() => telemetry(page, "time"), { timeout: 60_000 }).toBeCloseTo(s, 1);
  const v = await page.getByTestId("telemetry").evaluate((dl) => {
    const v = (id: string) =>
      parseFloat(dl.querySelector(`[data-telemetry="${id}"]`)!.textContent!);
    return {
      x: v("x"),
      z: v("z"),
      speed: v("speed"),
      heading: v("heading"),
      yawrate: v("yawrate"),
    };
  });
  await page.getByRole("button", { name: "Live" }).click();
  return v;
}

test.describe("car starters drive", () => {
  test.skip(!process.env.COMPILER_URL, "needs COMPILER_URL (the compiler service)");
  test.setTimeout(400_000);

  test("ackermann-car: the figure eight turns left, then right", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await openAndRun(page, "ackermann-car", "robot-ackermann");
    // The left loop (steer +25°): after 2 s the car has turned left (heading up, z negative).
    const left = await at(page, 2);
    expect(left.heading).toBeGreaterThan(45);
    expect(left.z).toBeLessThan(-0.2);
    // The right loop from 8.2 s: by 10 s it is on the +z side of the start.
    const right = await at(page, 10);
    expect(right.z).toBeGreaterThan(0.2);
    expect(right.yawrate).toBeLessThan(-10);
    expect(errors).toEqual([]);
  });

  test("lane-keeping: the car follows the lane round the first corner", async ({ page }) => {
    // The lane keeper has no page of its own (it is the A10 car without its colour sensor).
    await page.goto("/playground?example=robot-lane-keeping");
    await expect(page.locator('[data-part="qtr1"]')).toBeVisible({ timeout: 30_000 });
    await page.getByRole("tab", { name: "Sandbox" }).click();
    await page.getByText("Top-down 2D", { exact: true }).click();
    await page.getByRole("button", { name: "Run" }).click();
    await expect(page.getByTestId("telemetry")).toBeVisible({ timeout: 90_000 });
    // Along the bottom side (z = 1) and round the right-hand corner: by 9 s it heads −z.
    expect(Math.abs((await at(page, 3)).z - 1)).toBeLessThan(0.03);
    const corner = await at(page, 9);
    expect(corner.x).toBeGreaterThan(1.4);
    expect(corner.z).toBeLessThan(0.5);
  });

  test("traffic-signs-and-lights: the car waits at the red light, then goes", async ({ page }) => {
    await openAndRun(page, "traffic-signs-and-lights", "robot-traffic-lights");
    // Still red at 3.5 s: waiting before its stop line (x 0.25).
    const red = await at(page, 3.5);
    expect(red.x).toBeLessThan(0.3);
    expect(red.speed).toBeLessThan(0.05);
    // Green at 4 s: it drives on through the crossing.
    expect((await at(page, 8)).x).toBeGreaterThan(0.7);
  });

  test("automatic-parking: the car reverses into the space", async ({ page }) => {
    await openAndRun(page, "automatic-parking", "robot-parking");
    // In the space between x −0.25 and 0.4, beside the curb (z 0.7).
    const { x, z, heading } = await at(page, 12);
    expect(x).toBeGreaterThan(-0.25);
    expect(x).toBeLessThan(0.4);
    expect(z).toBeGreaterThan(0.52);
    expect(Math.abs(heading)).toBeLessThan(15);
  });

  test("race-car: the ESC arms and the car laps fast", async ({ page }) => {
    await openAndRun(page, "race-car", "robot-race-car");
    await expect.poll(() => telemetry(page, "speed"), { timeout: 180_000 }).toBeGreaterThan(1.5);
  });

  test("car-with-trailer: forward, then reversing", async ({ page }) => {
    await openAndRun(page, "car-with-trailer", "robot-trailer");
    const { x } = await at(page, 2);
    expect(x).toBeGreaterThan(0.3);
    expect((await at(page, 5)).x).toBeLessThan(x);
  });
});

test("the car robot pages link the course and their starters", async ({ page }) => {
  for (const slug of ["ackermann-car", "traffic-signs-and-lights", "automatic-parking"]) {
    await page.goto(`/robotics/${slug}`);
    await expect(page.getByTestId("open-starter")).toBeVisible();
    await expect(page.getByText("coming in a later release")).toHaveCount(0);
    await expect(page.getByRole("main").locator('a[href="/courses/car-like-steering"]')).toHaveText(
      "Car-like steering and autonomous driving",
    );
  }
  // No graded lesson uses these yet: the page opens the starter and says it is for exploring.
  for (const slug of ["four-wheel-drive", "race-car", "car-with-trailer"]) {
    await page.goto(`/robotics/${slug}`);
    await expect(page.getByTestId("open-starter")).toBeVisible();
    await expect(page.getByTestId("starter-only")).toBeVisible();
    await expect(page.getByRole("main").locator('a[href^="/courses/"]')).toHaveCount(0);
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
