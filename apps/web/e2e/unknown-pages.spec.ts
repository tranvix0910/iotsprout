/**
 * Course, lesson and legal URLs that do not exist answer HTTP 404 on the first request. These
 * pages stream, so without a check before streaming the first visitor got a 200 "not found".
 * Each run uses fresh slugs, so every request below is the first one for its URL.
 */
import { expect, test } from "@playwright/test";

test("unknown course, lesson and legal pages answer 404 the first time", async ({ page }) => {
  const r = () => `qa-${crypto.randomUUID().slice(0, 8)}`;
  for (const path of [`/courses/${r()}`, `/courses/arduino-basics/${r()}`, `/legal/${r()}`]) {
    const res = await page.goto(path);
    expect(res?.status(), path).toBe(404);
    await expect(page.getByText("Page not found")).toBeVisible();
  }
});

test("real course, lesson and legal pages still answer 200", async ({ page }) => {
  for (const path of [
    "/courses/arduino-basics",
    "/courses/arduino-basics/01-blink",
    "/courses/iot-with-mqtt/03-remote-control",
    "/legal/privacy",
    "/legal/third-party-notices",
  ]) {
    const res = await page.goto(path);
    expect(res?.status(), path).toBe(200);
  }
  expect((await page.request.get("/courses/arduino-basics/opengraph-image")).status()).toBe(200);
});
