/**
 * Navigation starters (A4–A7, W8): each robot page opens its ready-to-run starter in the
 * playground, Run compiles it and the robot really moves the way its job needs. The run tests
 * need COMPILER_URL (the compiler service), like the other Run tests.
 */
import { ROBOT_TYPES } from "@iotsprout/robot/robot-types";
import { expect, test, type Page } from "@playwright/test";

const num = async (page: Page, id: string) =>
  parseFloat(await page.locator(`[data-telemetry="${id}"]`).innerText());

interface Case {
  id: string;
  /** Simulated seconds to wait for. */
  until: number;
  /** The robot's floor position [x, z] at the start and a check on it later. */
  check: (x: number, z: number) => boolean;
  what: string;
}

const CASES: Case[] = [
  // Start in cell (0, 0) centre (0.09, 0.09); the flood fill takes it out of the corner.
  {
    id: "A4",
    until: 6,
    check: (x, z) => Math.hypot(x - 0.09, z - 0.09) > 0.3,
    what: "leaves the start cell",
  },
  // Target (1, −0.5): after 6 s the car is close to it.
  {
    id: "A5",
    until: 6,
    check: (x, z) => Math.hypot(x - 1, z + 0.5) < 0.15,
    what: "reaches the target",
  },
  // The walker goes east, the car follows.
  { id: "A6", until: 5, check: (x) => x > 0.5, what: "follows the walker east" },
  // First waypoint (3, −4): north-east of the start.
  { id: "A7", until: 6, check: (x, z) => x > 0.8 && z < -1, what: "heads to the first waypoint" },
  // Start (−1.3, 0), finish 2 m east.
  { id: "W8", until: 5, check: (x) => x > 0, what: "crosses the rock field east" },
];

test.describe("navigation starters", () => {
  test.skip(!process.env.COMPILER_URL, "needs COMPILER_URL (the compiler service)");
  test.setTimeout(240_000);
  const slow = { timeout: 90_000 };

  for (const c of CASES) {
    const r = ROBOT_TYPES.find((t) => t.id === c.id)!;
    test(`${c.id} ${r.name}: the starter opens from its page and ${c.what}`, async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(`/robotics/${r.slug}`);
      await page.getByTestId("open-starter").click();
      await expect(page).toHaveURL(new RegExp(`example=${r.example}`));
      await expect(page.locator('[data-part="uno"] wokwi-arduino-uno')).toBeVisible(slow);
      await page.getByRole("tab", { name: "Sandbox" }).click();
      await expect(page.getByTestId("sandbox-idle")).toBeVisible(slow);
      await page.getByRole("button", { name: "Run" }).click();
      await expect(page.getByTestId("run-state")).toHaveText("Running", slow);
      await expect(page.getByTestId("telemetry")).toBeVisible(slow);
      await expect
        .poll(
          async () => Number(await page.getByTestId("telemetry").getAttribute("data-step")),
          slow,
        )
        .toBeGreaterThan(c.until * 1000);
      const x = await num(page, "x"),
        z = await num(page, "z");
      expect(c.check(x, z), `at (${x}, ${z})`).toBe(true);
      expect(errors).toEqual([]);
    });
  }
});

test("every navigation robot page links its starter and its course", async ({ page }) => {
  for (const id of ["A4", "A5", "A6", "A7", "W8"]) {
    const r = ROBOT_TYPES.find((t) => t.id === id)!;
    await page.goto(`/robotics/${r.slug}`);
    await expect(page.getByTestId("open-starter")).toHaveAttribute(
      "href",
      `/playground?example=${r.example}`,
    );
    const course = page.getByRole("main").locator(`a[href="/courses/${r.courses[0]}"]`);
    await expect(course).toBeVisible();
  }
});
