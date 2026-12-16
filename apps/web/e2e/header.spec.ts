/**
 * The site header fits a phone screen: every page that uses it stays inside a 390 px wide
 * viewport (no sideways scrolling), and every header link can be seen and tapped.
 */
import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";

const outbox = process.env.AUTH_EMAIL_OUTBOX;
const accounts = !!(process.env.DATABASE_URL && process.env.AUTH_SECRET && outbox);

const PAGES = [
  "/courses",
  "/courses/arduino-basics",
  "/playground",
  "/signin",
  "/dashboard",
  "/legal/privacy",
];

async function fits(page: Page, path: string) {
  await page.goto(path);
  await expect(page.getByRole("navigation", { name: "Account" })).toBeVisible();
  const { client, scroll } = await page.evaluate(() => ({
    client: document.documentElement.clientWidth,
    scroll: document.documentElement.scrollWidth,
  }));
  expect(scroll, `${path} is ${scroll} px wide in a ${client} px viewport`).toBeLessThanOrEqual(
    client,
  );
  for (const link of await page
    .getByRole("navigation", { name: "Account" })
    .getByRole("link")
    .all()) {
    const box = await link.boundingBox();
    expect(box, `${path}: ${await link.textContent()}`).not.toBeNull();
    expect(box!.x + box!.width, `${path}: ${await link.textContent()}`).toBeLessThanOrEqual(client);
  }
}

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("header pages do not scroll sideways and every header link is on screen", async ({
    page,
  }) => {
    for (const path of PAGES) await fits(page, path);
  });

  test("signed in, the longer account menu wraps instead of running off screen", async ({
    page,
  }) => {
    test.skip(!accounts, "needs DATABASE_URL, AUTH_SECRET and AUTH_EMAIL_OUTBOX");
    const email = `e2e-header-${crypto.randomUUID()}@example.com`;
    await page.goto("/signin?callbackUrl=%2Fprojects");
    await page.getByLabel("Email address").fill(email);
    await page.getByRole("button", { name: "Email me a sign-in link" }).click();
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
    for (const path of ["/projects", "/settings", "/courses"]) await fits(page, path);
  });
});
