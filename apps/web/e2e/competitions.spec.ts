/**
 * Competitions (T15.25). The Competitions page links from /robotics and opens each starter;
 * each starter runs in the Sandbox and really does its job (the sumo robot pushes the
 * opponent out of the ring, the line racer laps, the gate quad flies down the course). With
 * accounts configured (DATABASE_URL, AUTH_SECRET, AUTH_EMAIL_OUTBOX) a signed-in learner
 * submits the sumo run, the server re-runs it and the leaderboard shows it. Running needs
 * COMPILER_URL with the VL53L0X library.
 */
import { readFile } from "node:fs/promises";
import { ROBOT_TYPES } from "@iotsprout/robot/robot-types";
import { expect, test, type Page } from "@playwright/test";

const slow = { timeout: 150_000, intervals: [1000] };
const outbox = process.env.AUTH_EMAIL_OUTBOX;
const accounts = !!(process.env.DATABASE_URL && process.env.AUTH_SECRET && outbox);
const compiler = !!process.env.COMPILER_URL;

const text = (page: Page, id: string) =>
  page.evaluate((id) => document.querySelector(`[data-telemetry="${id}"]`)?.textContent ?? "", id);
const num = async (page: Page, id: string) => parseFloat(await text(page, id));
const xyz = async (page: Page, id: string) => (await text(page, id)).split(",").map(parseFloat);

async function runFrom(page: Page, competition: string, board: string) {
  await page.goto("/robotics/competitions");
  await page.getByTestId(`open-${competition}`).click();
  await expect(page.locator(`[data-part="${board}"]`)).toBeVisible({ timeout: 30_000 });
  await page.getByRole("tab", { name: "Sandbox" }).click();
  await page.getByText("Top-down 2D", { exact: true }).click();
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(page.getByTestId("run-state")).toHaveText("Running", { timeout: 120_000 });
  await expect(page.getByTestId("telemetry")).toBeVisible({ timeout: 30_000 });
}

test("the Competitions page is linked from /robotics and lists the three competitions", async ({
  page,
}) => {
  await page.goto("/robotics");
  await page.getByRole("link", { name: "Competitions and leaderboards" }).click();
  await expect(page).toHaveURL(/\/robotics\/competitions$/);
  for (const id of ["sumo", "line-race", "gate-race"])
    await expect(page.locator(`[data-competition="${id}"]`)).toBeVisible();
  // The sumo robot's page opens its starter and says nothing is missing.
  const sumo = ROBOT_TYPES.find((r) => r.id === "W14")!;
  await page.goto(`/robotics/${sumo.slug}`);
  await expect(page.getByText("coming in a later release")).toHaveCount(0);
  await expect(page.getByTestId("open-starter")).toHaveAttribute(
    "href",
    "/playground?example=robot-sumo",
  );
  await expect(page.getByRole("main").locator('a[href="/courses/competitions"]')).toBeVisible();
});

test.describe("competition starters run", () => {
  test.skip(!compiler, "needs COMPILER_URL (the compiler service)");
  test.setTimeout(300_000);

  test("sumo: the robot finds the opponent and pushes it out of the ring", async ({ page }) => {
    await runFrom(page, "sumo", "uno");
    await expect(page.getByTestId("submit-panel")).toBeVisible();
    await expect(page.getByTestId("serial")).toContainText("attack", slow);
    // The opponent leaves the 0.385 m ring; the robot stays in it.
    await expect
      .poll(async () => {
        const [x, , z] = await xyz(page, "obj-opponent");
        return Math.hypot(x!, z!);
      }, slow)
      .toBeGreaterThan(0.385);
    expect(Math.hypot(await num(page, "x"), await num(page, "z"))).toBeLessThan(0.385);
  });

  test("line race: the racer leaves the start and follows the loop round", async ({ page }) => {
    await runFrom(page, "line-race", "uno");
    // Past the far end of the first straight and back along the bottom.
    await expect.poll(() => num(page, "x"), slow).toBeGreaterThan(1);
    await expect.poll(() => num(page, "z"), slow).toBeLessThan(-0.5);
  });

  test("gate race: the quad climbs and flies down the course", async ({ page }) => {
    await runFrom(page, "gate-race", "nano");
    await expect.poll(() => num(page, "y"), slow).toBeGreaterThan(0.8);
    await expect.poll(() => num(page, "x"), slow).toBeGreaterThan(2.5);
  });
});

/** Signs in with a magic link for a fresh address (as accounts.spec.ts does). */
async function signIn(page: Page, callback: string) {
  const email = `e2e-${crypto.randomUUID()}@example.com`;
  await page.goto(`/signin?callbackUrl=${encodeURIComponent(callback)}`);
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  let url: string | undefined;
  await expect
    .poll(async () => {
      const lines = (await readFile(outbox!, "utf8").catch(() => "")).trim().split("\n");
      url = lines
        .filter(Boolean)
        .map((l) => JSON.parse(l) as { to: string; url: string })
        .findLast((m) => m.to === email)?.url;
      return !!url;
    })
    .toBe(true);
  const link = new URL(url!);
  await page.goto(link.pathname + link.search);
  await expect(page.getByTestId("account-email").filter({ visible: true })).toHaveText(email);
}

test.describe("leaderboard", () => {
  test.skip(!accounts || !compiler, "needs accounts and COMPILER_URL");
  test.setTimeout(240_000);

  test("a signed-in learner submits a sumo run; the server accepts it and ranks it", async ({
    page,
  }) => {
    await signIn(page, "/playground?example=robot-sumo");
    await expect(page.locator('[data-part="uno"]')).toBeVisible({ timeout: 30_000 });
    await page.getByRole("tab", { name: "Sandbox" }).click();
    const graded = page.waitForResponse(
      (r) => r.url().endsWith("/api/competitions/sumo") && r.request().method() === "POST",
      { timeout: 180_000 },
    );
    await page.getByTestId("submit-run").click();
    // Grading runs on a worker thread: the server keeps answering the leaderboard meanwhile
    // (on the request thread each answer would wait for the whole 7–13 s run).
    let done = false;
    void graded.then(() => (done = true));
    let slowest = 0;
    for (let i = 0; !done; i++) {
      const t0 = Date.now();
      expect((await page.request.get("/api/competitions/sumo")).status()).toBe(200);
      if (i > 0) slowest = Math.max(slowest, Date.now() - t0); // the first one may compile the route
      await page.waitForTimeout(250);
    }
    expect(slowest).toBeLessThan(2000);
    expect((await graded).status()).toBe(200);
    const result = page.getByTestId("submit-result");
    await expect(result).toHaveAttribute("data-outcome", "accepted", { timeout: 180_000 });
    await expect(result).toContainText("Accepted:");
    await page.goto("/robotics/competitions#sumo");
    const mine = page.getByTestId("board-sumo").locator("tr[data-you]");
    await expect(mine).toHaveCount(1);
    await expect(mine).toContainText("(you)");
    await expect(mine).toContainText(/\d+\.\d\d s/);
  });

  test("signed out, a submission is refused and nothing is ranked", async ({ request }) => {
    const r = await request.post("/api/competitions/sumo", { data: { code: "void setup(){}" } });
    expect(r.status()).toBe(401);
  });
});
