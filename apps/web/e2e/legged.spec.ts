/**
 * Legged robots (T15.16): each starter opens from its /robotics page, compiles, runs in the
 * sandbox and really walks forward (+x) without falling. Needs COMPILER_URL, like the other
 * Run tests.
 */
import { expect, test } from "@playwright/test";

const telemetry = async (page: import("@playwright/test").Page, id: string) =>
  parseFloat(await page.locator(`[data-telemetry="${id}"]`).innerText());

// Distances are a share of what the headless runs make in the same simulated time
// (legged.compile.test.ts), because a slow CI page may run the sandbox below real time.
const STARTERS = [
  { slug: "otto-biped", example: "robot-otto", metres: 0.05, maxTilt: 35 },
  // The humanoid stands and balances for about 5 s before its first step.
  { slug: "humanoid-biped", example: "robot-humanoid", metres: 0.04, maxTilt: 20 },
  { slug: "quadruped-8-servo", example: "robot-quadruped", metres: 0.15, maxTilt: 15 },
  { slug: "robot-dog", example: "robot-dog", metres: 0.2, maxTilt: 20 },
  { slug: "hexapod", example: "robot-hexapod", metres: 0.2, maxTilt: 15 },
  { slug: "jansen-walker", example: "robot-jansen", metres: 0.3, maxTilt: 20 },
];

test.describe("legged starters walk", () => {
  test.skip(!process.env.COMPILER_URL, "needs COMPILER_URL (the compiler service)");
  test.setTimeout(240_000);

  for (const s of STARTERS)
    test(`${s.slug}: the starter opens from its page and walks forward`, async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(`/robotics/${s.slug}`);
      const open = page.getByTestId("open-starter");
      await expect(open).toHaveAttribute("href", `/playground?example=${s.example}`);
      await open.click();
      await expect(page.locator('[data-part="uno"] wokwi-arduino-uno')).toBeVisible({
        timeout: 30_000,
      });
      await page.getByRole("tab", { name: "Sandbox" }).click();
      await page.getByRole("button", { name: "Run" }).click();
      await expect(page.getByTestId("run-state")).toHaveText("Running", { timeout: 90_000 });
      await expect(page.getByTestId("telemetry")).toBeVisible({ timeout: 30_000 });
      // Start once the robot has stood up (the sketches stand for 0.5–1 s first).
      await expect.poll(() => telemetry(page, "time"), { timeout: 60_000 }).toBeGreaterThan(1.5);
      const x0 = await telemetry(page, "x");
      // x, pitch, roll and height in one read: on a busy CI runner each read can take a minute.
      let last: Record<string, number> = {};
      await expect
        .poll(
          async () => {
            last = await page.evaluate(() =>
              Object.fromEntries(
                ["x", "pitch", "roll", "y"].map((id) => [
                  id,
                  parseFloat(document.querySelector(`[data-telemetry="${id}"]`)?.textContent ?? ""),
                ]),
              ),
            );
            return last.x! - x0;
          },
          { timeout: 150_000 },
        )
        .toBeGreaterThan(s.metres);
      expect(Math.abs(last.pitch!)).toBeLessThan(s.maxTilt);
      expect(Math.abs(last.roll!)).toBeLessThan(s.maxTilt);
      expect(last.y).toBeGreaterThan(0.03);
      expect(errors).toEqual([]);
    });
});

test("the legged robot pages link their course and starter", async ({ page }) => {
  for (const s of STARTERS) {
    await page.goto(`/robotics/${s.slug}`);
    await expect(page.getByTestId("open-starter")).toBeVisible();
    await expect(page.getByRole("main").locator('a[href="/courses/legged-robots"]')).toHaveText(
      "Legged robots",
    );
  }
  await page.goto("/robotics");
  // The hub links each course twice: in the learning path and in the course list.
  await expect(page.getByRole("main").locator('a[href="/courses/legged-robots"]')).toHaveText([
    "Legged robots",
    "Legged robots",
  ]);
});

test.describe("a legged lesson", () => {
  test.skip(!process.env.COMPILER_URL, "needs COMPILER_URL (the compiler service)");
  test.setTimeout(240_000);

  test("Check my work fails the start hexapod and passes the solution", async ({ page }) => {
    await page.goto("/courses/legged-robots/04-hexapod-tripod");
    await expect(
      page.getByRole("heading", { name: "Step 1: Group the legs into tripods" }),
    ).toBeVisible();
    await expect(page.locator('[data-part="pca1"]')).toBeVisible({ timeout: 60_000 });
    for (let i = 0; i < 2; i++)
      await page.getByRole("button", { name: "Next", exact: true }).click();
    const result = page.getByTestId("check-result");
    await page.getByRole("button", { name: "Check my work" }).click();
    await expect(result).toContainText("never reached zone", { timeout: 150_000 });
    await page.getByRole("button", { name: "Show a hint" }).click();
    page.once("dialog", (d) => void d.accept());
    await page.getByRole("button", { name: "Load the solution" }).click();
    await page.getByRole("button", { name: "Check my work" }).click();
    await expect(result).toContainText("All checks passed. Lesson complete!", { timeout: 150_000 });
  });
});
