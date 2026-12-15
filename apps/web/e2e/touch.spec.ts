import { expect, test, type Page } from "@playwright/test";
import { box, openPlayground, scale } from "./helpers";

type Pt = { x: number; y: number };
type TouchType = "touchStart" | "touchMove" | "touchEnd";

/** Two-finger gesture through the Chrome DevTools protocol (Playwright has no pinch helper). */
async function twoFinger(page: Page, from: [Pt, Pt], to: [Pt, Pt], steps = 8) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type: TouchType, pts: Pt[]) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: pts.map((p, id) => ({ x: p.x, y: p.y, id })),
    });
  await send("touchStart", from);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const at = (k: 0 | 1) => ({
      x: from[k].x + (to[k].x - from[k].x) * t,
      y: from[k].y + (to[k].y - from[k].y) * t,
    });
    await send("touchMove", [at(0), at(1)]);
  }
  await send("touchEnd", []);
}

test("pinch zooms and one finger pans on a tablet", async ({ page }) => {
  const { canvas, errors } = await openPlayground(page);
  const c = await box(canvas);
  const mid = { x: c.x + c.width / 2, y: c.y + c.height / 2 };
  await twoFinger(
    page,
    [
      { x: mid.x - 40, y: mid.y },
      { x: mid.x + 40, y: mid.y },
    ],
    [
      { x: mid.x - 100, y: mid.y },
      { x: mid.x + 100, y: mid.y },
    ],
  );
  await expect.poll(() => scale(canvas)).toBeGreaterThan(2);

  const board = page.locator('[data-part="uno"]');
  const before = await box(board);
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: TouchType, x: number, y: number) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: type === "touchEnd" ? [] : [{ x, y, id: 0 }],
    });
  const start = { x: c.x + c.width - 30, y: c.y + 30 };
  await touch("touchStart", start.x, start.y);
  for (let i = 1; i <= 5; i++) await touch("touchMove", start.x - i * 20, start.y + i * 10);
  await touch("touchEnd", 0, 0);
  const after = await box(board);
  expect(after.x - before.x).toBeCloseTo(-100, 0);
  expect(after.y - before.y).toBeCloseTo(50, 0);
  expect(errors).toEqual([]);
});

test("tapping a part selects it on a tablet", async ({ page }) => {
  await openPlayground(page);
  await page.locator('[data-part="led1"]').tap();
  await expect(page.getByRole("heading", { name: /LED led1/ })).toBeVisible();
});
