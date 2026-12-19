/**
 * Boat and underwater starters (S1–S6): each robot page opens its ready-to-run starter in the
 * playground, Run compiles it and the robot really floats and moves the way its job needs. The
 * run tests need COMPILER_URL (the compiler service), like the other Run tests.
 */
import { ROBOT_TYPES } from "@iotsprout/robot/robot-types";
import { expect, test } from "@playwright/test";

interface Case {
  id: string;
  /** Simulated seconds to wait for. */
  until: number;
  /** A check on the robot's position [x, y, z] (y is the height above the floor). */
  check: (x: number, y: number, z: number) => boolean;
  what: string;
  /** Pass if the check held at any poll before `until` (a waypoint passed on the way), not only at the end. */
  ever?: boolean;
}

const CASES: Case[] = [
  // Pool water level 0.5 m; the boat starts at x = −2 and the finish buoy is at x = 1.2.
  {
    id: "S1",
    until: 4,
    check: (x, y) => x > 0.5 && y > 0.45,
    what: "crosses the pool afloat",
  },
  {
    id: "S2",
    until: 4,
    check: (x, y, z) => z < -0.5 && y > 0.45,
    what: "turns left round the buoy",
  },
  // Lake level 1 m; it starts at x = −4 and the first two buoys are east, at (4, −3) and (6, 2).
  // A slow runner reads the position late, after the boat has rounded buoy 1 (it reaches the
  // last buoy, back at x = 0, after 15 s at the earliest), so check it has gone well east.
  {
    id: "S3",
    until: 8,
    check: (x, y) => x > 2 && y > 0.95,
    what: "heads east to the buoys",
    ever: true,
  },
  // Sailing lake level 1 m, start z = 6, wind from the north: it gains ground to windward.
  { id: "S4", until: 15, check: (x, y, z) => z < 3 && y > 0.95, what: "makes progress upwind" },
  // Dive tank level 2 m; at 1 m depth the ROV's chassis is about 1 m above the floor.
  { id: "S5", until: 15, check: (x, y) => Math.abs(y - 1) < 0.1, what: "holds 1 m depth" },
  // Fish tank: starts at x = −1.4.
  { id: "S6", until: 8, check: (x) => x > -1.1, what: "swims forward" },
];

test.describe("boat and underwater starters", () => {
  test.skip(!process.env.COMPILER_URL, "needs COMPILER_URL (the compiler service)");
  test.setTimeout(240_000);
  const slow = { timeout: 120_000 };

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
      // Step and position in one read, without waiting on elements that re-render each frame.
      const read = () =>
        page.evaluate(() => {
          const t = (id: string) =>
            parseFloat(document.querySelector(`[data-telemetry="${id}"]`)?.textContent ?? "");
          const step = document
            .querySelector('[data-testid="telemetry"]')
            ?.getAttribute("data-step");
          return { step: Number(step ?? 0), x: t("x"), y: t("y"), z: t("z") };
        });
      let seen = false;
      let last = { step: 0, x: NaN, y: NaN, z: NaN };
      await expect
        .poll(async () => {
          last = await read();
          seen ||= c.check(last.x, last.y, last.z);
          // A path check is done once it has held: no need to wait for `until` on a slow runner.
          return c.ever && seen ? Infinity : last.step;
        }, slow)
        .toBeGreaterThan(c.until * 1000);
      const { x, y, z } = last;
      expect(c.ever ? seen : c.check(x, y, z), `at (${x}, ${y}, ${z})`).toBe(true);
      expect(errors).toEqual([]);
    });
  }
});

test("every water robot page links its starter and its course", async ({ page }) => {
  for (const id of ["S1", "S2", "S3", "S4", "S5", "S6"]) {
    const r = ROBOT_TYPES.find((t) => t.id === id)!;
    await page.goto(`/robotics/${r.slug}`);
    await expect(page.getByTestId("open-starter")).toHaveAttribute(
      "href",
      `/playground?example=${r.example}`,
    );
    await expect(page.getByText("coming in a later release")).toHaveCount(0);
    const course = page.getByRole("main").locator(`a[href="/courses/${r.courses[0]}"]`);
    await expect(course).toBeVisible();
  }
});
