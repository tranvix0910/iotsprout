/**
 * Modules and sensors IoTSprout draws itself: every one can be placed and is drawn, and with
 * COMPILER_URL each starter example runs its module in the browser (see docs/SETUP.md).
 */
import { MODULES } from "@iotsprout/circuit";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { openPlayground } from "./helpers";

test("every module can be placed from the palette and is drawn", async ({ page }) => {
  const { errors } = await openPlayground(page);
  await page.getByLabel("Example").selectOption("new");
  const box = page.getByRole("combobox", { name: "Search parts" });
  let count = 1;
  for (const def of MODULES) {
    await box.fill(def.type);
    await expect(page.getByRole("option").first()).toHaveAttribute("data-palette", def.type);
    await box.press("Enter");
    count++;
    await expect(page.locator("[data-part]")).toHaveCount(count);
    const placed = page.locator("[data-part]").last().locator(def.element);
    await expect(placed.locator("svg").first()).toBeVisible();
    await expect(placed).toHaveAttribute("aria-label", def.label);
  }
  expect(errors).toEqual([]);
});

/** Red channel of a pixel in a drawn module's display canvas (0 = dark, 255 = white). */
const screenPixel = (el: Locator, x: number, y: number) =>
  el.evaluate(
    (node, [px, py]) => {
      const c = node.querySelector("canvas")!;
      return c.getContext("2d")!.getImageData(px!, py!, 1, 1).data[0];
    },
    [x, y],
  );

async function run(page: Page, example: string) {
  const { errors } = await openPlayground(page);
  await page.getByLabel("Example").selectOption(example);
  await page.getByRole("button", { name: "Run" }).click();
  await expect(page.getByTestId("run-state")).toHaveText("Running", { timeout: 90_000 });
  return { errors, serial: page.getByTestId("serial") };
}

test.describe("modules in the run loop", () => {
  test.skip(!process.env.COMPILER_URL, "needs COMPILER_URL (the compiler service)");
  test.setTimeout(120_000);

  test("the e-paper shows the picture after its refresh, and keeps it", async ({ page }) => {
    const { errors, serial } = await run(page, "epaper");
    const epd = page.locator('[data-part="epd1"] iotsprout-epaper-290');
    // After the first refresh the filled circle is black and the margin white paper.
    await expect(serial).toContainText("Refreshed 1", { timeout: 15_000 });
    await expect.poll(() => screenPixel(epd, 64, 140), { timeout: 5000 }).toBe(0);
    expect(await screenPixel(epd, 5, 5)).toBe(255);
    await page.getByRole("button", { name: "Stop" }).click();
    expect(await screenPixel(epd, 64, 140)).toBe(0);
    expect(errors).toEqual([]);
  });

  test("the 4-pin OLED draws the title and the uptime bar", async ({ page }) => {
    const { errors, serial } = await run(page, "oled-i2c");
    await expect(serial).toContainText("Display ready", { timeout: 5000 });
    const oled = page.locator('[data-part="oled1"] iotsprout-ssd1306-i2c');
    // The bar's outline (drawRect(0, 48, 128, 12)) is lit; the space under the title is dark.
    await expect.poll(() => screenPixel(oled, 64, 48), { timeout: 5000 }).toBe(255);
    expect(await screenPixel(oled, 64, 20)).toBe(0);
    expect(errors).toEqual([]);
  });
});
