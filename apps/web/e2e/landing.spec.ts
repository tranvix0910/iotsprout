import { expect, test } from "@playwright/test";

test("landing page plays the pixel scene, and Pause stops it", async ({ page }) => {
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

  const demo = page.getByTestId("pixel-demo");
  const time = () => demo.getAttribute("data-time");
  const first = await time();
  await expect.poll(time).not.toBe(first);
  await demo.getByRole("button", { name: "Pause the animation" }).click();
  const paused = await time();
  await page.waitForTimeout(300);
  expect(await time()).toBe(paused);
  await demo.getByRole("button", { name: "Play the animation" }).click();
  await expect.poll(time).not.toBe(paused);

  const footer = page.getByRole("navigation", { name: "Footer" });
  for (const name of ["Privacy", "Terms", "Third-party notices"])
    await expect(footer.getByRole("link", { name })).toBeVisible();
  expect(errors).toEqual([]);
});

test("the pixel scene stands still for people who prefer less motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const demo = page.getByTestId("pixel-demo");
  await expect(demo.getByRole("button", { name: "Play the animation" })).toBeVisible();
  const still = await demo.getAttribute("data-time");
  await page.waitForTimeout(500);
  await expect(demo).toHaveAttribute("data-time", still!);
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
