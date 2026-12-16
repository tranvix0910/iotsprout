import { expect, test } from "@playwright/test";

test("landing page runs the traffic-light demo and the button lets people cross", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto("/");

  await expect(page.getByRole("heading", { level: 1 })).toContainText("IoT project");
  await expect(page.getByRole("link", { name: "Start lesson 1: Blink" })).toHaveAttribute(
    "href",
    "/courses/arduino-basics/01-blink",
  );
  await expect(page.getByRole("link", { name: "Traffic light" }).first()).toBeVisible();

  const demo = page.getByTestId("mini-demo");
  await expect(demo).toHaveAttribute("data-state", "running", { timeout: 15_000 });
  const lamp = (name: string) => demo.locator(`[data-lamp="${name}"]`);
  await expect(lamp("green")).toHaveAttribute("data-on", "true");

  const button = demo.getByRole("button", { name: "Press to cross" });
  await button.dispatchEvent("pointerdown", { pointerId: 1 });
  await expect(lamp("yellow")).toHaveAttribute("data-on", "true", { timeout: 5_000 });
  await button.dispatchEvent("pointerup", { pointerId: 1 });
  await expect(lamp("green")).toHaveAttribute("data-on", "false");
  await expect(lamp("red")).toHaveAttribute("data-on", "true", { timeout: 5_000 });
  await expect(lamp("green")).toHaveAttribute("data-on", "true", { timeout: 10_000 });

  const footer = page.getByRole("navigation", { name: "Footer" });
  for (const name of ["Privacy", "Terms", "Third-party notices"])
    await expect(footer.getByRole("link", { name })).toBeVisible();
  expect(errors).toEqual([]);
});

test("legal pages render with their license anchors", async ({ page }) => {
  await page.goto("/legal/third-party-notices");
  await expect(
    page.getByRole("main").getByRole("heading", { level: 1, name: "Third-party notices" }),
  ).toBeVisible();
  await expect(page.locator("#license-text-1")).toBeAttached();
  await page.goto("/legal/privacy");
  await expect(
    page.getByRole("main").getByRole("heading", { level: 1, name: "Privacy policy" }),
  ).toBeVisible();
});

test("SEO files and security headers", async ({ request }) => {
  const home = await request.get("/");
  expect(home.headers()["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(home.headers()["x-content-type-options"]).toBe("nosniff");
  const html = await home.text();
  expect(html).toContain('property="og:image"');
  expect(html).toContain('rel="canonical"');

  expect(await (await request.get("/robots.txt")).text()).toContain("Sitemap:");
  expect(await (await request.get("/sitemap.xml")).text()).toContain(
    "/courses/arduino-basics/10-traffic-light",
  );
  const og = await request.get("/courses/arduino-basics/01-blink/opengraph-image");
  expect(og.headers()["content-type"]).toBe("image/png");
});

test("an unknown address shows the site's not-found page with a way back", async ({ page }) => {
  expect((await page.goto("/no-such-page"))!.status()).toBe(404);
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
  await expect(main.getByRole("link", { name: "Back to the start page" })).toHaveAttribute(
    "href",
    "/",
  );
  await expect(page.getByRole("link", { name: "Courses" }).first()).toBeVisible();
});
