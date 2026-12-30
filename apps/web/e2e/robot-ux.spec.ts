/**
 * UX review round 1 (Phase 15): the Robot tab without WebGL, the sandbox controls on small
 * screens, keyboard use of the workspace tabs and the world editor, text contrast and
 * headings on the /robotics pages, and the block diagrams on robot pages and lessons.
 */
import { expect, test, type Page } from "@playwright/test";

const SAMPLE = "/playground?example=robot-square";

function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}

async function openTab(page: Page, view: "sandbox") {
  await page.goto(`${SAMPLE}&view=${view}`);
  await expect(page.getByRole("tab", { name: "Sandbox" })).toBeVisible({ timeout: 60_000 });
}

/**
 * Every visible text node in `main` against its nearest opaque background, WCAG 2 contrast.
 * Returns the ones under 4.5:1 (the AA limit for normal text). A small in-page check rather
 * than axe-core, whose MPL-2.0 licence the project does not take.
 */
function lowContrast(page: Page) {
  return page.evaluate(() => {
    // Tailwind 4 writes lab() colours: let a canvas turn any CSS colour into sRGB + alpha.
    const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
    const rgb = (c: string) => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = c;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
      return [r!, g!, b!, a! / 255];
    };
    const lum = ([r, g, b]: number[]) => {
      const f = (v: number) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * f(r!) + 0.7152 * f(g!) + 0.0722 * f(b!);
    };
    const bgOf = (el: Element | null): number[] => {
      for (; el; el = el.parentElement) {
        // A pixel button paints its face on ::before.
        for (const pseudo of ["::before", null]) {
          const c = rgb(getComputedStyle(el, pseudo).backgroundColor);
          if (c[3]! > 0.9) return c.slice(0, 3);
        }
      }
      return [28, 25, 23]; // the page's stone-900 background
    };
    const bad: string[] = [];
    const walk = document.createTreeWalker(document.querySelector("main")!, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const el = n.parentElement!;
      if (!n.textContent?.trim() || el.closest("svg") || !el.checkVisibility()) continue;
      const fg = rgb(getComputedStyle(el).color);
      const [a, b] = [lum(fg), lum(bgOf(el))];
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      if (ratio < 4.5) bad.push(`${ratio.toFixed(2)} "${n.textContent.trim().slice(0, 40)}"`);
    }
    return bad;
  });
}

test.describe("robot UX", () => {
  test.setTimeout(120_000);

  test("workspace tabs follow the ARIA tabs pattern", async ({ page }) => {
    await openTab(page, "sandbox");
    const tabs = page.getByRole("tablist", { name: "Workspace" }).getByRole("tab");
    await expect(tabs).toHaveCount(4);
    // One tab stop: only the selected tab is in the tab order.
    for (const [i, name] of ["Circuit", "Robot", "World", "Sandbox"].entries())
      await expect(tabs.nth(i)).toHaveAttribute("tabindex", name === "Sandbox" ? "0" : "-1");
    const sandbox = page.getByRole("tab", { name: "Sandbox" });
    await sandbox.focus();
    await page.keyboard.press("ArrowLeft");
    const world = page.getByRole("tab", { name: "World" });
    await expect(world).toBeFocused();
    await expect(world).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("world-editor")).toBeVisible();
    await page.keyboard.press("ArrowRight");
    await expect(sandbox).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("ArrowRight"); // wraps round to the first tab
    await expect(page.getByRole("tab", { name: "Circuit" })).toBeFocused();
    await page.keyboard.press("End");
    await expect(sandbox).toBeFocused();
    await page.keyboard.press("Home");
    await expect(page.getByRole("tab", { name: "Circuit" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  test("resize handles announce their size", async ({ page }) => {
    await openTab(page, "sandbox");
    const seps = page.getByRole("separator");
    expect(await seps.count()).toBeGreaterThan(0);
    for (const s of await seps.all()) await expect(s).toHaveAttribute("aria-valuenow", /^\d+$/);
  });

  for (const size of [
    { width: 375, height: 812 },
    { width: 1024, height: 768 },
  ])
    test(`sandbox controls stay inside their panel at ${size.width}×${size.height}`, async ({
      page,
    }) => {
      await page.setViewportSize(size);
      await openTab(page, "sandbox");
      const panel = page.locator("#view-panel-sandbox");
      const aside = page.getByRole("complementary", { name: "Sandbox controls" });
      const inAside = (x: number, y: number) =>
        page.evaluate(
          ([x, y]) =>
            !!document.elementFromPoint(x!, y!)?.closest('[aria-label="Sandbox controls"]'),
          [x, y],
        );
      // Bring the panel's bottom edge on screen: just below it is the code panel, not controls.
      await panel.evaluate((el) => el.scrollIntoView({ block: "end" }));
      let p = (await panel.boundingBox())!;
      const a = (await aside.boundingBox())!;
      expect(await inAside(a.x + 20, p.y + p.height + 6)).toBe(false);
      // Scrolled inside the panel, the last control shows within the panel and takes clicks.
      const last = aside.locator("> *").last();
      await last.scrollIntoViewIfNeeded();
      p = (await panel.boundingBox())!;
      const l = (await last.boundingBox())!;
      expect(l.y).toBeGreaterThanOrEqual(p.y - 1);
      expect(l.y + Math.min(l.height, 10)).toBeLessThanOrEqual(p.y + p.height + 1);
      expect(await inAside(l.x + 10, l.y + Math.min(l.height, 10) / 2)).toBe(true);
    });

  test("the world editor works from the keyboard", async ({ page }) => {
    const errors = collectErrors(page);
    await openTab(page, "sandbox");
    await page.getByRole("tab", { name: "World" }).click();
    const counts = page.getByTestId("world-counts");
    const before = (await counts.textContent())!;
    const obstacles = () => Number(/(\d+) obstacles/.exec(before)![1]);
    // The tool radios are visually hidden; a keyboard user focuses one and presses Space.
    await page.getByRole("radio", { name: "Obstacle" }).focus();
    await page.keyboard.press("Space");
    await expect(page.getByRole("radio", { name: "Obstacle" })).toBeChecked();
    await page.getByTestId("world-cursor-x").fill("0.3");
    await page.getByTestId("world-cursor-z").fill("-0.2");
    await page.getByTestId("world-add-point").click();
    await expect(counts).toContainText(`${obstacles() + 1} obstacles`);
    const item = page
      .getByTestId("world-items")
      .getByRole("button", { name: `Obstacle ${obstacles() + 1}` });
    await item.focus();
    await page.keyboard.press("Enter");
    await expect(item).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("world-selected-at")).toHaveText("(0.3, -0.2) m");
    await page.getByRole("button", { name: "Move x plus" }).click();
    await expect(page.getByTestId("world-selected-at")).toHaveText("(0.35, -0.2) m");
    expect(errors).toEqual([]);
  });

  test("robot pages have one h1, readable text and their own physics diagram", async ({ page }) => {
    for (const path of ["/robotics", "/robotics/catalog", "/robotics/self-balancing-robot"]) {
      await page.goto(path);
      await expect(page.locator("h1"), path).toHaveCount(1);
      expect(await lowContrast(page), path).toEqual([]);
    }
    await expect(page.getByTestId("robot-physics")).toContainText("inverted pendulum");
    const fig = page.getByTestId("block-diagram");
    await expect(fig).toBeVisible();
    await expect(fig).toHaveAttribute("tabindex", "0");
    await expect(fig).toHaveAccessibleName("Balance loop with encoder loop");
  });

  test("competition links keep the robot's name as written", async ({ page }) => {
    await page.goto("/robotics/competitions");
    await expect(page.getByRole("link", { name: /About this robot: Sumo/ })).toBeVisible();
  });
});
