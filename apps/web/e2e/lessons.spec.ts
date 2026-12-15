/**
 * Courses and the lesson player. The signed-out tests run everywhere; the account test needs
 * DATABASE_URL, AUTH_SECRET and AUTH_EMAIL_OUTBOX like accounts.spec.ts.
 */
import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";

const outbox = process.env.AUTH_EMAIL_OUTBOX;
const accounts = !!(process.env.DATABASE_URL && process.env.AUTH_SECRET && outbox);

const watchErrors = (page: Page) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  return errors;
};

const BLINK = "/courses/arduino-basics/01-blink";
const wires = (page: Page) => page.locator("[data-wire]");
// Next keeps recently visited pages mounted but hidden, so match the visible copy.
const percent = (page: Page) => page.getByTestId("course-percent").filter({ visible: true });

async function openLesson(page: Page, url = BLINK) {
  await page.goto(url);
  await expect(page.getByTestId("step")).toBeVisible();
  await expect(page.getByTestId("canvas")).toBeVisible();
  await expect(page.locator('[data-part="led1"]')).toBeVisible();
}

test.describe("signed out", () => {
  test.setTimeout(60_000);

  test("the catalog and course page list the lessons", async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto("/courses");
    await expect(page.getByRole("heading", { name: "Arduino Basics" })).toBeVisible();
    await expect(page.getByText(/beginner · 10 lessons/i)).toBeVisible();
    await page.getByRole("link", { name: "Arduino Basics" }).click();
    await expect(page).toHaveURL(/\/courses\/arduino-basics$/);
    await expect(page.getByTestId("lesson-list").getByRole("listitem")).toHaveCount(10);
    await expect(percent(page)).toHaveText("0% complete");
    await expect(page.getByRole("link", { name: "Start the course" })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("steps, hints, solution, progress and continue", async ({ page }) => {
    const errors = watchErrors(page);
    await openLesson(page);
    await expect(page.getByTestId("lesson-intro")).toContainText("Arduino Uno");
    await expect(page.getByTestId("part-list")).toHaveText("Arduino Uno, LED, Resistor");
    await expect(page.getByRole("heading", { name: "Step 1: Wire the LED" })).toBeVisible();
    // The start project: parts placed, no wires yet.
    await expect(wires(page)).toHaveCount(0);

    // Hint first, then the solution, which loads into the playground.
    await expect(page.getByTestId("hint")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Load the solution" })).toHaveCount(0);
    await page.getByRole("button", { name: "Show a hint" }).click();
    await expect(page.getByTestId("hint")).toContainText("no resistor");
    page.once("dialog", (d) => void d.accept());
    await page.getByRole("button", { name: "Load the solution" }).click();
    await expect(wires(page)).toHaveCount(3);

    // Next marks the step done and moves on; the work stays when moving between steps.
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Step 2: Make pin 13 an output" }),
    ).toBeVisible();
    await expect(page).toHaveURL(/step=2/);
    await expect(page.getByRole("button", { name: "Step 1: Wire the LED (done)" })).toBeVisible();
    await expect(page.getByTestId("hint")).toHaveCount(0);
    await expect(wires(page)).toHaveCount(3);
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Step 1: Wire the LED" })).toBeVisible();

    // Progress and the work survive a reload; the course page shows percent and Continue.
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await page.waitForTimeout(600); // the draft is written 400 ms after the last change
    await page.goto("/courses/arduino-basics");
    await expect(percent(page)).not.toHaveText("0% complete");
    await page.getByTestId("continue").click();
    await expect(page).toHaveURL(/01-blink\?step=2/);
    await expect(
      page.getByRole("heading", { name: "Step 2: Make pin 13 an output" }),
    ).toBeVisible();
    await expect(page.getByTestId("progress-source")).toHaveText("Progress saved in this browser");
    await expect(wires(page)).toHaveCount(3);

    // Start over puts the starting project back.
    page.once("dialog", (d) => void d.accept());
    await page.getByRole("button", { name: "Load the starting project" }).click();
    await expect(wires(page)).toHaveCount(0);

    // Jumping ahead does not count a step as done; Next does.
    await page.getByRole("button", { name: "Step 3: Blink" }).click();
    await page.getByRole("button", { name: "Finish lesson" }).click();
    await expect(page.getByRole("button", { name: "Step done" })).toBeDisabled();
    await expect(page.getByText("Lesson complete.")).toHaveCount(0);
    await page.getByRole("button", { name: "Step 2: Make pin 13 an output" }).click();
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await expect(page.getByText("Lesson complete.")).toBeVisible();
    const quiz = page.getByTestId("quiz");
    await quiz.getByLabel("To limit the current so the LED and the pin are not damaged").check();
    await expect(quiz.getByText("Right.")).toBeVisible();
    await quiz.getByLabel("The cathode (shorter leg)").check();
    await expect(quiz.getByText("Not quite.")).toBeVisible();
    await page.getByRole("link", { name: "Go to the next lesson" }).click();
    await expect(page).toHaveURL(/02-digital-output/);
    await expect(page.getByRole("heading", { name: "Step 1: Wire three LEDs" })).toBeVisible();

    // Back to the course by a client-side link: the progress shown is fresh.
    await page
      .getByTestId("lesson-intro")
      .filter({ visible: true })
      .getByRole("link", { name: "Arduino Basics" })
      .click();
    await expect(page).toHaveURL(/\/courses\/arduino-basics$/);
    await expect(page.getByTestId("lesson-list").filter({ visible: true })).toContainText("Done");
    await expect(page.getByTestId("continue").filter({ visible: true })).toContainText(
      "Digital output",
    );
    expect(errors).toEqual([]);
  });

  test("an unknown lesson or course shows not found", async ({ page }) => {
    // The page streams, so the status is already sent; the body is the not-found page.
    for (const url of ["/courses/arduino-basics/99-nope", "/courses/nope"]) {
      await page.goto(url);
      await expect(page.getByText("This page could not be found.")).toBeVisible();
    }
  });
});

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
  await expect(page.getByTestId("account-email")).toHaveText(email);
}

test.describe("signed in", () => {
  test.skip(!accounts, "needs DATABASE_URL, AUTH_SECRET and AUTH_EMAIL_OUTBOX");
  test.setTimeout(90_000);

  test("progress made signed out moves into the account and follows the user", async ({
    browser,
  }) => {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    const errors = watchErrors(page);
    await openLesson(page);
    await expect(page.getByTestId("progress-source")).toHaveText("Progress saved in this browser");
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await expect(page.getByRole("button", { name: "Step 1: Wire the LED (done)" })).toBeVisible();

    await signIn(page, BLINK);
    await expect(page.getByTestId("progress-source")).toHaveText("Progress saved to your account");
    await expect(
      page.getByRole("heading", { name: "Step 2: Make pin 13 an output" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "Step 2: Make pin 13 an output (done)" }),
    ).toBeVisible();

    // A fresh browser with only the session cookie sees the same progress.
    const cookies = await ctx.cookies();
    const other = await browser.newContext();
    await other.addCookies(cookies);
    const page2 = await other.newPage();
    const errors2 = watchErrors(page2);
    await page2.goto("/courses/arduino-basics");
    await expect(page2.getByTestId("continue")).toContainText("Blink, step 3");
    await expect(page2.getByTestId("course-percent")).not.toHaveText("0% complete");
    expect([...errors, ...errors2]).toEqual([]);
    await Promise.all([ctx.close(), other.close()]);
  });
});

test.describe("running a lesson", () => {
  test.skip(!process.env.COMPILER_URL, "needs COMPILER_URL (the compiler service)");
  test.setTimeout(90_000);

  test("the loaded solution compiles and blinks in the lesson playground", async ({ page }) => {
    const errors = watchErrors(page);
    await openLesson(page);
    await page.getByRole("button", { name: "Show a hint" }).click();
    page.once("dialog", (d) => void d.accept());
    await page.getByRole("button", { name: "Load the solution" }).click();
    await expect(wires(page)).toHaveCount(3);
    await page.getByRole("button", { name: "Run", exact: true }).click();
    await expect(page.getByTestId("run-state")).toHaveText("Running", { timeout: 60_000 });
    const led = page.locator('[data-part="led1"] wokwi-led');
    await expect(led).toHaveJSProperty("value", true, { timeout: 3000 });
    await expect(led).toHaveJSProperty("value", false, { timeout: 3000 });
    await page.getByRole("button", { name: "Stop", exact: true }).click();
    expect(errors).toEqual([]);
  });
});
