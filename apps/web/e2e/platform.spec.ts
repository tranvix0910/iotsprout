/**
 * Phase 12 in the browser: roles, moderation, classes, assignments, search, profiles and
 * account settings. The signed-in tests need DATABASE_URL, AUTH_SECRET, AUTH_EMAIL_OUTBOX and
 * ADMIN_EMAILS listing e2e-admin1@example.com to e2e-admin3@example.com (one per test, so the
 * 3-links-per-10-minutes sign-in limit is never hit; see docs/SETUP.md).
 */
import { readFile } from "node:fs/promises";
import { expect, test, type Browser, type Page } from "@playwright/test";

const outbox = process.env.AUTH_EMAIL_OUTBOX;
const ADMIN = (n: 1 | 2 | 3) => `e2e-admin${n}@example.com`;
const accounts = !!(
  process.env.DATABASE_URL &&
  process.env.AUTH_SECRET &&
  outbox &&
  [1, 2, 3].every((n) => process.env.ADMIN_EMAILS?.includes(ADMIN(n as 1)))
);

const watchErrors = (page: Page) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  return errors;
};
/** Console errors except the expected HTTP refusals the browser logs on its own. */
const real = (errors: string[]) => errors.filter((e) => !/status of 40[034]/.test(e));

async function signIn(page: Page, email: string, callback = "/dashboard") {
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

async function user(browser: Browser, email = `e2e-${crypto.randomUUID()}@example.com`) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const errors = watchErrors(page);
  await signIn(page, email);
  return { ctx, page, errors, email };
}

test.describe("search (no account needed)", () => {
  test("Ctrl+K opens quick search; arrows and Enter open a result", async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto("/courses");
    await expect(page.getByRole("main").getByRole("heading", { name: "Courses" })).toBeVisible();
    const box = page.getByRole("combobox", { name: "Quick search" });
    // The shortcut works once the header has hydrated.
    await expect(async () => {
      await page.keyboard.press("ControlOrMeta+k");
      await expect(box).toBeFocused({ timeout: 500 });
    }).toPass();
    await box.fill("servo");
    const options = page.getByRole("listbox", { name: "Results" }).getByRole("option");
    await expect(options.first()).toContainText("Servo");
    await box.press("ArrowDown");
    await expect(options.first()).toHaveAttribute("aria-selected", "true");
    await box.press("Enter");
    await expect(page).toHaveURL(/\/courses\/arduino-basics\/09-servo/);

    // Enter with nothing picked opens the results page.
    await page.keyboard.press("ControlOrMeta+k");
    await box.fill("traffic light");
    await expect(options.first()).toContainText(/traffic light/i);
    await box.press("Enter");
    await expect(page).toHaveURL(/\/search\?q=traffic\+light|\/search\?q=traffic%20light/);
    await expect(page.getByTestId("search-results")).toContainText("Final project: traffic light");
    await page.keyboard.press("Escape");
    expect(errors).toEqual([]);
  });

  test("an example result opens that example in the playground", async ({ page }) => {
    await page.goto("/search?q=melody");
    await page.locator('a[href="/playground?example=melody"]').click();
    await expect(page.getByLabel("Example")).toHaveValue("melody");
  });
});

test.describe("with accounts", () => {
  test.skip(!accounts, "needs DATABASE_URL, AUTH_SECRET, AUTH_EMAIL_OUTBOX and ADMIN_EMAILS");
  test.setTimeout(180_000);

  test("learners and signed-out visitors cannot open admin or teacher pages", async ({
    browser,
    request,
  }) => {
    const anon = await request.get("/admin", { maxRedirects: 0 });
    expect(anon.status()).toBe(307);
    expect(anon.headers().location).toMatch(/\/signin\?callbackUrl=%2Fadmin/);
    const l = await user(browser);
    for (const path of ["/admin", "/admin/users", "/admin/reports", "/admin/audit", "/teach"]) {
      const r = await l.page.goto(path);
      expect(r!.status(), path).toBe(403);
      await expect(l.page.getByRole("heading", { name: "You do not have access" })).toBeVisible();
    }
    for (const path of ["/api/admin/users", "/api/admin/stats", "/api/classes"]) {
      const r = await l.page.request.get(path);
      expect(r.status(), path).toBe(403);
    }
    await l.ctx.close();
  });

  test("report → admin queue → action, logged in the audit log", async ({ browser }) => {
    const owner = await user(browser);
    const reporter = await user(browser);
    const admin = await user(browser, ADMIN(1));

    // The owner shares a project; the reporter reports it from the playground.
    await owner.page.goto("/playground");
    await owner.page.getByLabel("Project name").fill("Spammy project");
    await owner.page.getByRole("button", { name: "Save" }).click();
    await expect(owner.page.getByTestId("save-state")).toHaveText("Saved");
    await owner.page.getByLabel("Public link").check();
    await expect(owner.page.getByTestId("project-message")).toContainText("Anyone with the link");
    const id = new URL(owner.page.url()).searchParams.get("project")!;

    await reporter.page.goto(`/playground?project=${id}`);
    await expect(reporter.page.getByTestId("save-state")).toHaveText("Read-only");
    await reporter.page.getByRole("button", { name: "Report" }).click();
    const dialog = reporter.page.getByRole("dialog", { name: "Report this project" });
    await dialog.getByLabel("Spam or advertising").check();
    await dialog.getByLabel("Details (optional)").fill("Links to a shop");
    await dialog.getByRole("button", { name: "Send report" }).click();
    await expect(
      reporter.page.getByText("Thanks. An admin will look at your report."),
    ).toBeVisible();

    // The admin unpublishes it with a reason.
    await admin.page.goto("/admin/reports");
    const item = admin.page
      .getByTestId("report-list")
      .getByRole("listitem")
      .filter({ hasText: "Spammy project" });
    await expect(item).toContainText("Links to a shop");
    await item.getByLabel("Reason for your decision").fill("Advertising");
    await item.getByRole("button", { name: "Unpublish" }).click();
    await expect(admin.page.getByText("Done: unpublish.")).toBeVisible();
    await expect(item).toHaveCount(0);

    // The project is private now.
    await reporter.page.goto(`/playground?project=${id}`);
    await expect(reporter.page.getByTestId("project-message")).toHaveText(
      "That project does not exist or is private.",
    );

    await admin.page.goto("/admin/audit");
    const row = admin.page
      .getByTestId("audit-log")
      .getByRole("row")
      .filter({ hasText: "report.unpublish" })
      .first();
    await expect(row).toContainText(ADMIN(1));
    await expect(row).toContainText(owner.email);
    await expect(row).toContainText("Advertising");

    // Suspending the owner signs them out and hides them.
    await admin.page.goto(`/admin/users?q=${encodeURIComponent(owner.email)}`);
    await admin.page.getByRole("link", { name: owner.email }).click();
    await admin.page.getByLabel("Reason (kept in the audit log)").fill("Repeated spam");
    await admin.page.getByRole("button", { name: "Suspend" }).click();
    await expect(admin.page.getByTestId("user-status")).toContainText("Suspended since");
    await owner.page.goto("/projects");
    await expect(owner.page).toHaveURL(/\/signin/);

    expect([...real(owner.errors), ...real(reporter.errors), ...real(admin.errors)]).toEqual([]);
    await Promise.all([owner.ctx.close(), reporter.ctx.close(), admin.ctx.close()]);
  });

  test("statistics show aggregates", async ({ browser }) => {
    const admin = await user(browser, ADMIN(2));
    const r = await admin.page.goto("/admin");
    expect(r!.status()).toBe(200);
    await expect(admin.page.getByTestId("stats")).toContainText("accounts in total");
    await expect(
      admin.page.getByRole("heading", { name: "Checkpoint failure rates" }),
    ).toBeVisible();
    expect(real(admin.errors)).toEqual([]);
    await admin.ctx.close();
  });

  test("class, join code, assignments with submitted and late states, results and CSV", async ({
    browser,
  }) => {
    const admin = await user(browser, ADMIN(3));
    const teacher = await user(browser);
    const ann = await user(browser);
    const ben = await user(browser);

    // The admin makes the teacher a teacher.
    await admin.page.goto(`/admin/users?q=${encodeURIComponent(teacher.email)}`);
    await admin.page.getByRole("link", { name: teacher.email }).click();
    await admin.page.getByLabel("Reason (kept in the audit log)").fill("Teaches 7B");
    await admin.page.getByLabel("Role").selectOption("teacher");
    await admin.page.getByRole("button", { name: "Change role" }).click();
    await expect(admin.page.getByText("Role changed to teacher.")).toBeVisible();

    // The teacher creates a class and assigns a lesson (due later) and a project (overdue).
    const t = teacher.page;

    await t.goto("/teach");
    await t.getByLabel("New class name").fill("Class 7B");
    await t.getByRole("button", { name: "Create class" }).click();
    await expect(t.getByTestId("class-name")).toHaveText("Class 7B");
    const code = (await t.getByTestId("join-code").textContent())!;
    const link = (await t.getByTestId("join-link").textContent())!;
    expect(link).toContain(`/join?code=${code}`);
    // A full load, so the class list Next keeps mounted (hidden) is gone.
    await t.reload();

    await t.getByRole("combobox", { name: "Lesson" }).selectOption({ label: "Blink" });
    await t.getByLabel(/^Due/).fill("2099-01-01T12:00");
    await t.getByRole("button", { name: "Assign", exact: true }).click();
    await expect(t.getByText("Assigned.")).toBeVisible();

    await t.getByLabel("A starting project").check();
    await t.getByLabel(/Starting project/).setInputFiles({
      name: "night-light.sprout.json",
      mimeType: "application/json",
      buffer: Buffer.from(
        JSON.stringify({
          version: 1,
          board: "arduino-uno",
          parts: [{ id: "uno", type: "arduino-uno", x: 60, y: 60, rotation: 0, props: {} }],
          wires: [],
          code: "void setup() {}\nvoid loop() {}\n",
        }),
      ),
    });
    await t.getByLabel(/^Title/).fill("Night light");
    await t.getByLabel(/^Due/).fill("2000-01-01T12:00");
    await t.getByRole("button", { name: "Assign", exact: true }).click();
    await expect(t.getByRole("listitem").filter({ hasText: "Night light" })).toBeVisible();

    // A wrong code fails clearly; the link joins.
    await ann.page.goto("/dashboard");
    await ann.page.getByLabel("Join code").fill("WRONG234");
    await ann.page.getByRole("button", { name: "Join class" }).click();
    await expect(ann.page.getByRole("alert").filter({ hasText: /./ })).toContainText(
      "No class has that code",
    );
    await ann.page.goto(new URL(link).pathname + new URL(link).search);
    await expect(ann.page.getByLabel("Join code")).toHaveValue(code);
    await ann.page.getByRole("button", { name: "Join class" }).click();
    await expect(ann.page.getByText("You joined Class 7B.")).toBeVisible();
    await ben.page.goto(`/join?code=${code}`);
    await ben.page.getByRole("button", { name: "Join class" }).click();
    await expect(ben.page.getByText("You joined Class 7B.")).toBeVisible();

    // Ann sees both assignments, starts the project and hands it in late.
    await ann.page.goto("/dashboard");
    const night = ann.page.locator('[data-assignment="Night light"]');
    const blink = ann.page.locator('[data-assignment="Blink"]');
    await expect(night.getByTestId("state")).toHaveText("Overdue");
    await expect(blink.getByTestId("state")).toHaveText("Not started");
    await expect(blink).toContainText("due 2099-01-01");
    await night.getByRole("button", { name: "Start" }).click();
    await expect(ann.page).toHaveURL(/\/playground\?project=/);
    await expect(ann.page.getByLabel("Project name")).toHaveValue("Night light");
    await ann.page.goto("/dashboard");
    await night.getByRole("button", { name: "Hand in" }).click();
    await expect(ann.page.getByText('Handed in "Night light" (late).')).toBeVisible();
    await expect(night.getByTestId("state")).toHaveText("Submitted late");

    // Ann finishes the Blink lesson before its due date: submitted.
    await ann.page.goto("/courses/arduino-basics/01-blink");
    await expect(ann.page.getByTestId("progress-source")).toHaveText(
      "Progress saved to your account",
    );
    for (const n of [1, 2]) {
      await ann.page.getByRole("button", { name: "Next", exact: true }).click();
      await expect(
        ann.page.getByRole("button", { name: new RegExp(`^Step ${n}: .*\\(done\\)$`) }),
      ).toBeVisible();
    }
    await ann.page.getByRole("button", { name: "Finish lesson" }).click();
    await expect(ann.page.getByText("Lesson complete.")).toBeVisible();
    const quiz = ann.page.getByTestId("quiz");
    const questions = quiz.locator("fieldset");
    const n = await questions.count();
    const saved = ann.page.waitForResponse((r) => r.url().endsWith("/api/quiz") && r.ok());
    for (let i = 0; i < n; i++) await questions.nth(i).getByRole("radio").first().check();
    await saved;
    await ann.page.goto("/dashboard");
    await expect(blink.getByTestId("state")).toHaveText("Submitted");

    // The teacher sees results for both learners and opens the submission read-only.
    await t.reload();
    const annRow = t.getByTestId("results").getByRole("row").filter({ hasText: ann.email });
    await expect(annRow).toContainText("Submitted late");
    await expect(annRow).toContainText("Submitted");
    await expect(annRow).toContainText("3/3 steps");
    await expect(annRow).toContainText(/quiz \d+\/\d+/);
    const benRow = t.getByTestId("results").getByRole("row").filter({ hasText: ben.email });
    await expect(benRow).toContainText("Overdue");
    await expect(benRow).toContainText("Not started");
    await annRow.getByRole("link", { name: "View" }).click();
    await expect(t.getByText("Night light").first()).toBeVisible();
    await t.getByRole("link", { name: /Open in the playground/ }).click();
    await expect(t.getByTestId("save-state")).toHaveText("Read-only");
    await expect(t.getByTestId("project-message")).toContainText("read-only");
    await t.goBack();
    await t.goBack();

    const [download] = await Promise.all([
      t.waitForEvent("download"),
      t.getByRole("link", { name: "Download CSV" }).click(),
    ]);
    expect(download.suggestedFilename()).toBe("class-7b-results.csv");
    const csv = await readFile((await download.path())!, "utf8");
    expect(csv).toContain(ann.email);
    expect(csv).toContain('"Submitted late"');

    // Another learner cannot see the class results.
    expect(
      (
        await ben.page.request.get(t.url().replace(/\/teach\//, "/api/classes/") + "/results")
      ).status(),
    ).toBe(403);

    // The teacher archives the class; joining again fails clearly.
    await t.getByRole("button", { name: "Archive class" }).click();
    await expect(t.getByText("Class archived.")).toBeVisible();
    const late = await user(browser);
    await late.page.goto(`/join?code=${code}`);
    await late.page.getByRole("button", { name: "Join class" }).click();
    await expect(late.page.getByRole("alert").filter({ hasText: /./ })).toContainText("archived");

    for (const u of [admin, teacher, ann, ben, late]) expect(real(u.errors)).toEqual([]);
    await Promise.all([admin, teacher, ann, ben, late].map((u) => u.ctx.close()));
  });

  test("profile: private is 404, public shows what is enabled; export and delete", async ({
    browser,
  }) => {
    const u = await user(browser);
    const handle = `e2e-${crypto.randomUUID().slice(0, 8)}`;
    const p = u.page;
    await p.goto("/settings");
    await p.getByLabel("Display name").fill("Profile Tester");
    await p.getByLabel(/^Handle/).fill(handle);
    await p.getByRole("button", { name: "Save settings" }).click();
    await expect(p.getByText("Settings saved.")).toBeVisible();

    const anon = await browser.newPage();
    expect((await anon.goto(`/u/${handle}`))!.status()).toBe(404);

    await p.getByLabel("Make my profile public").check();
    await p.getByLabel("Show my public projects").uncheck();
    await Promise.all([
      p.waitForResponse((r) => r.url().endsWith("/api/me/settings") && r.ok()),
      p.getByRole("button", { name: "Save settings" }).click(),
    ]);
    expect((await anon.goto(`/u/${handle}`))!.status()).toBe(200);
    await expect(anon.getByRole("heading", { name: "Profile Tester" })).toBeVisible();
    await expect(anon.getByTestId("profile-courses")).toBeVisible();
    await expect(anon.getByTestId("profile-projects")).toHaveCount(0);
    await expect(anon.getByText(u.email)).toHaveCount(0);

    const [download] = await Promise.all([
      p.waitForEvent("download"),
      p.getByRole("link", { name: "Export my data" }).click(),
    ]);
    const data = JSON.parse(await readFile((await download.path())!, "utf8"));
    expect(data.user).toMatchObject({ email: u.email, handle, name: "Profile Tester" });

    await p.getByLabel(/to confirm/).fill(u.email);
    p.once("dialog", (d) => void d.accept());
    await p.getByRole("button", { name: "Delete my account" }).click();
    await expect(p).toHaveURL(/\/$/);
    expect((await anon.goto(`/u/${handle}`))!.status()).toBe(404);
    await p.goto("/projects");
    await expect(p).toHaveURL(/\/signin/);
    expect(real(u.errors)).toEqual([]);
    await Promise.all([u.ctx.close(), anon.close()]);
  });
});
