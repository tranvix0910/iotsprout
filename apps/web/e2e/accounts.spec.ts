/**
 * Accounts and projects in the browser. Without DATABASE_URL only the "not configured" checks
 * run; with DATABASE_URL, AUTH_SECRET and AUTH_EMAIL_OUTBOX (see docs/SETUP.md) the full flow
 * signs in through the email link the dev server writes to the outbox file.
 */
import { readFile } from "node:fs/promises";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { openPlayground } from "./helpers";

const outbox = process.env.AUTH_EMAIL_OUTBOX;
const accounts = !!(process.env.DATABASE_URL && process.env.AUTH_SECRET && outbox);

test.describe("without accounts configured", () => {
  test.skip(accounts, "accounts are configured");

  test("the sign-in page says what is not configured", async ({ page }) => {
    await page.goto("/signin");
    await expect(page.getByRole("main").getByRole("status")).toContainText(
      "Accounts are not configured",
    );
    await expect(page.getByTestId("unconfigured")).toContainText("GitHub");
    await expect(page.getByTestId("unconfigured")).toContainText("Google");
    await expect(page.getByRole("main").getByRole("status")).toContainText(
      "AUTH_SECRET, DATABASE_URL",
    );
    // The dev server logs magic links, so email needs no mail server here.
    await expect(page.getByTestId("unconfigured")).not.toContainText("Email link");
  });

  test("the playground still works and offers export", async ({ page }) => {
    const { errors } = await openPlayground(page);
    await expect(page.getByRole("button", { name: "Export" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Save" })).toHaveCount(0);
    expect(errors).toEqual([]);
  });
});

/** Signs in with a magic link for a fresh address and returns the address. */
async function signIn(page: Page, callback = "/projects") {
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
  // The link points at AUTH_URL or the request host; open it on this server.
  const link = new URL(url!);
  await page.goto(link.pathname + link.search);
  await expect(page.getByTestId("account-email").filter({ visible: true })).toHaveText(email);
  return email;
}

const watchErrors = (page: Page) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  return errors;
};

async function newUser(browser: Browser) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const errors = watchErrors(page);
  const email = await signIn(page);
  return { ctx, page, errors, email };
}

test.describe("with accounts", () => {
  test.skip(!accounts, "needs DATABASE_URL, AUTH_SECRET and AUTH_EMAIL_OUTBOX");
  test.setTimeout(90_000);

  test("protected pages send signed-out visitors to sign-in", async ({ page }) => {
    await page.goto("/projects");
    await expect(page).toHaveURL(/\/signin\?callbackUrl=%2Fprojects/);
    await expect(page.getByLabel("Email address")).toBeVisible();
  });

  test("the session cookie is httpOnly", async ({ browser }) => {
    const { ctx } = await newUser(browser);
    const cookie = (await ctx.cookies()).find((c) => c.name.endsWith("authjs.session-token"));
    expect(cookie?.httpOnly).toBe(true);
    expect(cookie?.sameSite).toBe("Lax");
    await ctx.close();
  });

  test("save, reload with a draft, rename, share, fork and delete", async ({ browser }) => {
    const alice = await newUser(browser);
    const page = alice.page;
    await page.goto("/playground");
    await expect(page.getByTestId("canvas")).toBeVisible();
    await page.getByLabel("Project name").fill("My blink");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByTestId("save-state")).toHaveText("Saved");
    await expect(page).toHaveURL(/project=[0-9a-f-]{36}/);
    const id = new URL(page.url()).searchParams.get("project")!;

    // Unsaved work survives a reload, then syncs on the next save.
    await page.locator(`[data-palette="led"]`).click();
    await expect(page.getByTestId("save-state")).toHaveText("Unsaved changes");
    const parts = await page.locator("[data-part]").count();
    // The draft is written 400 ms after the last edit; wait for it rather than a fixed time.
    await expect
      .poll(() => page.evaluate((k) => localStorage.getItem(k), `iotsprout:draft:v1:${id}`))
      .not.toBeNull();
    await page.reload();
    await expect(page.getByTestId("project-message")).toContainText("Restored unsaved changes");
    await expect(page.locator("[data-part]")).toHaveCount(parts);
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByTestId("save-state")).toHaveText("Saved");
    await page.reload();
    await expect(page.locator("[data-part]")).toHaveCount(parts);
    await expect(page.getByTestId("save-state")).toHaveText("Saved");

    // Bob cannot open it while it is private.
    const bob = await newUser(browser);
    await bob.page.goto(`/playground?project=${id}`);
    await expect(bob.page.getByTestId("project-message")).toHaveText(
      "That project does not exist or is private.",
    );
    // That 404 was the point; the browser logs it as a console error.
    const denied = bob.errors.splice(0).filter((e) => !/status of 404/.test(e));
    expect(denied).toEqual([]);

    // Shared: Bob and a signed-out visitor see it read-only; Bob forks it.
    await page.getByLabel("Public link").check();
    await expect(page.getByTestId("project-message")).toContainText("Anyone with the link");
    const anon = await browser.newPage();
    const anonErrors = watchErrors(anon);
    await anon.goto(`/playground?project=${id}`);
    await expect(anon.getByTestId("save-state")).toHaveText("Read-only");
    await expect(anon.getByLabel("Project name")).toHaveValue("My blink");
    await expect(anon.locator("[data-part]")).toHaveCount(parts);
    await expect(anon.getByText("Sign in to fork it.")).toBeVisible();

    await bob.page.goto(`/playground?project=${id}`);
    await expect(bob.page.getByTestId("save-state")).toHaveText("Read-only");
    await bob.page.getByRole("button", { name: "Fork" }).click();
    await expect(bob.page.getByTestId("project-message")).toHaveText("Forked into your projects.");
    await expect(bob.page.getByLabel("Project name")).toHaveValue("My blink (fork)");
    await expect(bob.page).not.toHaveURL(new RegExp(id));
    await bob.page.goto("/projects");
    await expect(bob.page.getByTestId("project-list")).toContainText("My blink (fork)");

    // Rename and delete from the projects page.
    await page.goto("/projects");
    await page.getByRole("button", { name: "Rename My blink" }).click();
    await page.getByLabel("New name").fill("Blink v2");
    await page.getByRole("button", { name: "Save name" }).click();
    await expect(page.getByTestId("project-list")).toContainText("Blink v2");
    await page.reload();
    await expect(page.getByTestId("project-list")).toContainText("Blink v2");
    page.once("dialog", (d) => void d.accept());
    await page.getByRole("button", { name: "Delete Blink v2" }).click();
    await expect(page.getByText("No saved projects yet.")).toBeVisible();

    // Bob's fork outlives the original.
    await bob.page.reload();
    await expect(bob.page.getByTestId("project-list")).toContainText("My blink (fork)");

    expect([...alice.errors, ...bob.errors, ...anonErrors]).toEqual([]);
    await Promise.all([alice.ctx.close(), bob.ctx.close(), anon.close()]);
  });

  test("export downloads a .sprout.json that imports back", async ({ browser }, info) => {
    const { ctx, page, errors } = await newUser(browser);
    await page.goto("/playground");
    await expect(page.getByTestId("canvas")).toBeVisible();
    await page.getByLabel("Project name").fill("Round trip");
    const parts = await page.locator("[data-part]").count();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Export" }).click(),
    ]);
    expect(download.suggestedFilename()).toBe("round-trip.sprout.json");
    const path = info.outputPath("round-trip.sprout.json");
    await download.saveAs(path);

    page.once("dialog", (d) => void d.accept()); // "Replace your unsaved changes?"
    await page.getByLabel("Example").selectOption("new");
    await expect(page.locator("[data-part]")).toHaveCount(1);
    await page.getByTestId("import-file").setInputFiles(path);
    await expect(page.locator("[data-part]")).toHaveCount(parts);
    await expect(page.getByLabel("Project name")).toHaveValue("round trip");
    await expect(page.getByTestId("save-state")).toHaveText("Unsaved changes");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByTestId("save-state")).toHaveText("Saved");

    await page.getByTestId("import-file").setInputFiles({
      name: "bad.sprout.json",
      mimeType: "application/json",
      buffer: Buffer.from(
        JSON.stringify({ version: 1, board: "esp32", parts: [], wires: [], code: "" }),
      ),
    });
    await expect(page.getByTestId("project-message")).toHaveText(
      "That file is not a valid IoTSprout project.",
    );
    await expect(page.getByTestId("import-issues")).toContainText("board");
    await expect(page.locator("[data-part]")).toHaveCount(parts);
    expect(errors).toEqual([]);
    await ctx.close();
  });
});
