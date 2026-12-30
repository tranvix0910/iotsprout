/**
 * Courses and the lesson player. The signed-out tests run everywhere; the account test needs
 * DATABASE_URL, AUTH_SECRET and AUTH_EMAIL_OUTBOX like accounts.spec.ts.
 */
import { readFileSync, readdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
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
    await page.getByRole("link", { name: "Arduino Basics", exact: true }).click();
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
    // The lesson is graded on its own board, so the board cannot be switched here.
    await expect(page.getByTestId("board")).toHaveText("Board: Arduino Uno");
    await expect(page.getByLabel("Board", { exact: true })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Step 1: Wire the LED" })).toBeVisible();
    // The start project: parts placed, no wires yet.
    await expect(wires(page)).toHaveCount(0);

    // Hint first, then the solution, which loads into the playground.
    await expect(page.getByTestId("hint")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Load the solution" })).toHaveCount(0);
    await page.getByRole("button", { name: "Show a hint" }).click();
    await expect(page.getByTestId("hint")).toContainText("no resistor");
    // The wiring check fails on the start project, and Next stays locked.
    await expect(page.getByRole("button", { name: "Next", exact: true })).toBeDisabled();
    await expect(page.getByRole("button", { name: /Step 2: .*\(locked\)/ })).toBeDisabled();
    await page.getByRole("button", { name: "Check my work" }).click();
    const result = page.getByTestId("check-result");
    await expect(result).toContainText("0 of 2 checks passed");
    await expect(result).toContainText("led1 pin A is not connected to uno:13");
    await expect(page.getByRole("button", { name: "Next", exact: true })).toBeDisabled();

    page.once("dialog", (d) => void d.accept());
    await page.getByRole("button", { name: "Load the solution" }).click();
    await expect(wires(page)).toHaveCount(3);

    // Passing the check marks the step done and unlocks Next; the work stays between steps.
    await page.getByRole("button", { name: "Check my work" }).click();
    await expect(result).toContainText("All checks passed. The next step is unlocked.");
    await expect(page.getByRole("button", { name: "Step 1: Wire the LED (done)" })).toBeVisible();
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

    // Step 1 stays done after starting over. Step 2 has no checks, so Next moves on; the
    // last step is only done once its checks pass, which needs the compiler (tested below).
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Step 3: Blink" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Finish lesson" })).toHaveCount(0);
    await expect(page.getByTestId("check")).toContainText("Pin 13 keeps blinking");
    await expect(page.getByText("Lesson complete.")).toHaveCount(0);

    // The quiz scores each answer, and the score is kept with the progress.
    const quiz = page.getByTestId("quiz");
    await quiz.getByLabel("To limit the current so the LED and the pin are not damaged").check();
    await expect(quiz.getByText("Right.")).toBeVisible();
    await quiz.getByLabel("The cathode (shorter leg)").check();
    await expect(quiz.getByText("Not quite.")).toBeVisible();
    await quiz.getByLabel("Pin 13 stays an input, so digitalWrite cannot light the LED").check();
    await expect(quiz.getByTestId("quiz-score")).toHaveText("2 of 3 right.");
    await expect(quiz.getByTestId("quiz-best")).toHaveText("Best score saved: 2 of 3.");
    await page.reload();
    await expect(page.getByTestId("quiz-best")).toHaveText("Best score saved: 2 of 3.");

    await page.goto("/courses/arduino-basics/02-digital-output");
    await expect(page).toHaveURL(/02-digital-output/);
    await expect(page.getByRole("heading", { name: "Step 1: Wire three LEDs" })).toBeVisible();

    // Back to the course by a client-side link: the progress shown is fresh.
    await page
      .getByTestId("lesson-intro")
      .filter({ visible: true })
      .getByRole("link", { name: "Arduino Basics", exact: true })
      .click();
    await expect(page).toHaveURL(/\/courses\/arduino-basics$/);
    await expect(page.getByTestId("continue").filter({ visible: true })).toContainText(
      "Blink, step 3",
    );
    expect(errors).toEqual([]);
  });

  test("the inline example in the lesson runs its precompiled firmware", async ({ page }) => {
    const errors = watchErrors(page);
    await openLesson(page, `${BLINK}?step=1`);
    await expect(page.getByTestId("lesson-image")).toHaveAttribute("alt", /Pin 13 goes to/);
    // Step 3 holds the example; open it through the URL like a shared link.
    await page.evaluate(() =>
      localStorage.setItem(
        "iotsprout:progress:v1",
        JSON.stringify({ "arduino-basics/01-blink": { steps: [1], current: 3, updatedAt: 1 } }),
      ),
    );
    await page.goto(`${BLINK}?step=3`);
    const sim = page.getByTestId("inline-simulator");
    await expect(sim).toBeVisible();
    await sim.getByRole("button", { name: "Run this example" }).click();
    const led = sim.locator('[data-part="led1"] wokwi-led');
    await expect(led).toHaveJSProperty("value", true, { timeout: 5000 });
    await expect(led).toHaveJSProperty("value", false, { timeout: 3000 });
    await sim.getByRole("button", { name: "Stop" }).click();
    expect(errors).toEqual([]);
  });

  test("an unknown lesson or course shows not found", async ({ page }) => {
    // The page streams, so the status is already sent; the body is the not-found page.
    for (const url of ["/courses/arduino-basics/99-nope", "/courses/nope"]) {
      await page.goto(url);
      await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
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
  await expect(page.getByTestId("account-email").filter({ visible: true })).toHaveText(email);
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
    await page.getByRole("button", { name: "Show a hint" }).click();
    page.once("dialog", (d) => void d.accept());
    await page.getByRole("button", { name: "Load the solution" }).click();
    await page.getByRole("button", { name: "Check my work" }).click();
    await expect(page.getByTestId("check-result")).toContainText("All checks passed");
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

  test("Check my work compiles, grades in the browser and completes the lesson", async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await openLesson(page);
    await page.getByRole("button", { name: "Show a hint" }).click();
    page.once("dialog", (d) => void d.accept());
    await page.getByRole("button", { name: "Load the solution" }).click();
    await page.getByRole("button", { name: "Check my work" }).click();
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Step 3: Blink" })).toBeVisible();

    // The starter code fails with reasons.
    page.once("dialog", (d) => void d.accept());
    await page.getByRole("button", { name: "Load the starting project" }).click();
    await page.getByRole("button", { name: "Check my work" }).click();
    const result = page.getByTestId("check-result");
    await expect(result).toContainText(/\d of \d checks passed/, { timeout: 60_000 });
    await expect(result).toContainText("Check your wires");
    await expect(page.getByText("Lesson complete.")).toHaveCount(0);

    // The solution passes, which finishes the lesson.
    await page.getByRole("button", { name: "Show a hint" }).click();
    page.once("dialog", (d) => void d.accept());
    await page.getByRole("button", { name: "Load the solution" }).click();
    await page.getByRole("button", { name: "Check my work" }).click();
    await expect(result).toContainText("All checks passed. Lesson complete!", { timeout: 60_000 });
    await expect(page.getByTestId("check-list").locator('[data-passed="false"]')).toHaveCount(0);
    await expect(page.getByText("Lesson complete.")).toBeVisible();
    expect(errors).toEqual([]);
  });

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

/** Lesson ids and step counts of Arduino Basics, read from the content. */
function basicsLessons() {
  // Playwright runs from apps/web.
  const root = join(process.cwd(), "../../content/courses/arduino-basics/");
  return readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => ({
      id: `arduino-basics/${d.name}`,
      steps: (readFileSync(`${root}${d.name}/lesson.md`, "utf8").match(/^## Step \d+:/gm) ?? [])
        .length,
    }));
}

test.describe("certificate", () => {
  test.skip(!accounts, "needs DATABASE_URL, AUTH_SECRET and AUTH_EMAIL_OUTBOX");
  test.setTimeout(90_000);

  test("finishing the course issues a shareable certificate anyone can verify", async ({
    browser,
  }) => {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    const errors = watchErrors(page);
    await signIn(page, "/courses/arduino-basics");

    // Not finished: no certificate yet, and the server refuses one.
    await expect(percent(page)).toHaveText("0% complete");
    await expect(page.getByTestId("certificate-panel")).toHaveCount(0);
    const early = await page.request.post("/api/certificates", {
      data: { course: "arduino-basics", name: "Ada" },
    });
    expect(early.status()).toBe(409);

    // Finish every step of every lesson (the lesson UI path is covered above).
    for (const l of basicsLessons()) {
      const steps = Array.from({ length: l.steps }, (_, i) => i + 1);
      const res = await page.request.put("/api/progress", {
        data: { lessonId: l.id, steps, current: l.steps },
      });
      expect(res.ok(), l.id).toBe(true);
    }
    await page.reload();
    await expect(percent(page)).toHaveText("100% complete");
    await page.getByLabel("Name on your certificate").fill("  Ada   Lovelace ");
    await page.getByRole("button", { name: "Get my certificate" }).click();
    await page.getByTestId("certificate-link").click();
    await expect(page).toHaveURL(/\/certificates\/[0-9a-f-]{36}$/);
    const url = page.url();
    const id = url.split("/").pop()!;
    await expect(page.getByTestId("certificate-name")).toHaveText("Ada Lovelace");
    await expect(page.getByTestId("certificate")).toContainText("Arduino Basics");
    await expect(page.getByTestId("certificate-id")).toHaveText(`Certificate ID ${id}`);

    // Anyone with the link sees it, without signing in; a made-up id is not found.
    const stranger = await browser.newContext();
    const page2 = await stranger.newPage();
    const errors2 = watchErrors(page2);
    await page2.goto(url);
    await expect(page2.getByTestId("certificate-name")).toHaveText("Ada Lovelace");
    await page2.goto(`/certificates/${crypto.randomUUID()}`);
    await expect(page2.getByRole("heading", { name: "Page not found" })).toBeVisible();
    await page2.goto("/certificates/not-an-id");
    await expect(page2.getByRole("heading", { name: "Page not found" })).toBeVisible();

    // Asking again keeps the same certificate.
    await page.goto("/courses/arduino-basics");
    await expect(page.getByTestId("certificate-link")).toHaveAttribute(
      "href",
      `/certificates/${id}`,
    );
    // The 404 pages log a failed request; nothing else may error.
    expect([...errors, ...errors2.filter((e) => !/404/.test(e))]).toEqual([]);
    await Promise.all([ctx.close(), stranger.close()]);
  });
});

test.describe("a robot lesson", () => {
  test.skip(!process.env.COMPILER_URL, "needs COMPILER_URL (the compiler service)");
  test.setTimeout(150_000);

  test("Check my work grades the robot in its 3D sandbox", async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto("/courses/self-driving-basics/03-line-follower");
    await expect(page.getByRole("heading", { name: "Step 1: Wire the line sensor" })).toBeVisible();
    // The workbench loads after the text; checking before it exists does nothing.
    await expect(page.locator('[data-part="line1"]')).toBeVisible({ timeout: 60_000 });
    // The start project has no sensor wires: the wiring checks of step 1 fail.
    await page.getByRole("button", { name: "Check my work" }).click();
    const result = page.getByTestId("check-result");
    await expect(result).toContainText("is not connected to uno:A0", { timeout: 60_000 });
    await page.getByRole("button", { name: "Show a hint" }).click();
    page.once("dialog", (d) => void d.accept());
    await page.getByRole("button", { name: "Load the solution" }).click();
    await page.getByRole("button", { name: "Check my work" }).click();
    await expect(result).toContainText("All checks passed", { timeout: 60_000 });
    for (let i = 0; i < 3; i++)
      await page.getByRole("button", { name: "Next", exact: true }).click();
    // The last step runs the lesson's checkpoints: the car drives 12 s in the sandbox.
    await page.getByRole("button", { name: "Check my work" }).click();
    await expect(result).toContainText("All checks passed. Lesson complete!", { timeout: 120_000 });
    await expect(page.getByTestId("check-list")).toContainText("The car stays on the line");
    expect(errors).toEqual([]);
  });
});

test("a lesson opened again after going back keeps its code and editor", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/courses/arduino-basics");
  const lesson = page.locator(`main a[href^="${BLINK}"]`).first();
  const editor = page.locator(".monaco-editor").filter({ visible: true });
  for (let visit = 0; visit < 3; visit++) {
    await lesson.click();
    await expect(editor.locator(".view-line").first()).toBeVisible({ timeout: 45_000 });
    if (visit === 0) {
      await editor.locator(".view-line").first().click();
      await page.keyboard.press("ControlOrMeta+Home");
      await page.keyboard.type("// my note ");
    }
    await expect(editor).toContainText("my note");
    await page.goBack();
    await expect(lesson).toBeVisible();
  }
  expect(errors).toEqual([]);
});
