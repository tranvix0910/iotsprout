/**
 * The site header fits a phone screen: every page that uses it stays inside a 390 px wide
 * viewport (no sideways scrolling), and every link in its menus can be seen and tapped.
 */
import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";

const outbox = process.env.AUTH_EMAIL_OUTBOX;
const accounts = !!(process.env.DATABASE_URL && process.env.AUTH_SECRET && outbox);

const PAGES = [
  "/",
  "/courses",
  "/courses/arduino-basics",
  "/playground",
  "/signin",
  "/dashboard",
  "/legal/privacy",
];

/** Opens a header menu, checks that its links are on screen, and closes it with Escape. */
async function menuFits(page: Page, button: RegExp, menu: string) {
  await page.getByRole("banner").getByRole("button", { name: button }).click();
  const nav = page.getByRole("navigation", { name: menu });
  await expect(nav).toBeVisible();
  const width = page.viewportSize()!.width;
  // Tried again while the page is still loading: a link has no box while React replaces it.
  await expect(async () => {
    const links = await nav.getByRole("link").all();
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) {
      const box = (await link.boundingBox())!;
      expect(box.x, `${await link.textContent()}`).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, `${await link.textContent()}`).toBeLessThanOrEqual(width);
    }
  }).toPass({ timeout: 10_000 });
  await page.keyboard.press("Escape");
  await expect(nav).toBeHidden();
}

async function fits(page: Page, path: string) {
  await page.goto(path);
  // Until its content is there, a page may show a stand-in header that is replaced, menu and all.
  await expect(page.getByRole("main")).toBeVisible();
  await menuFits(page, /^Menu$/, "Main");
  const { client, scroll } = await page.evaluate(() => ({
    client: document.documentElement.clientWidth,
    scroll: document.documentElement.scrollWidth,
  }));
  expect(scroll, `${path} is ${scroll} px wide in a ${client} px viewport`).toBeLessThanOrEqual(
    client,
  );
}

test("the main navigation marks the section the visitor is in", async ({ page }) => {
  await page.goto("/courses/arduino-basics");
  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(nav.getByRole("link", { name: "Courses" })).toHaveAttribute("aria-current", "true");
  await nav.getByRole("link", { name: "Robotics" }).click();
  await expect(nav.getByRole("link", { name: "Robotics" })).toHaveAttribute("aria-current", "page");
  await expect(nav.getByRole("link", { name: "Courses" })).not.toHaveAttribute("aria-current");
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("header pages do not scroll sideways and every menu link is on screen", async ({ page }) => {
    for (const path of PAGES) await fits(page, path);
  });

  test("the menu still opens after moving to another page with it", async ({ page }) => {
    await page.goto("/courses");
    for (const [name, url] of [
      ["Robotics", /\/robotics$/],
      ["Dashboard", /\/dashboard$/],
      ["Courses", /\/courses$/],
    ] as const) {
      await page.getByRole("button", { name: "Menu", exact: true }).click();
      const nav = page.getByRole("navigation", { name: "Main" });
      await nav.getByRole("link", { name }).click();
      await expect(page).toHaveURL(url);
      await expect(nav).toBeHidden();
    }
  });

  test("signed in, the account menu opens on screen and links to the settings", async ({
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
    await expect(page.getByTestId("account-email").filter({ visible: true })).toHaveText(email);
    for (const path of ["/projects", "/settings", "/courses"]) {
      await fits(page, path);
      await menuFits(page, /Account menu/, "Account");
    }
    await page.getByRole("button", { name: /Account menu/ }).click();
    await page.getByRole("link", { name: "Settings" }).click();
    await expect(page).toHaveURL(/\/settings$/);
  });
});
