import { expect, type Locator, type Page } from "@playwright/test";

export async function openPlayground(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto("/playground");
  await expect(page.getByTestId("canvas")).toBeVisible();
  await expect(page.locator('[data-part="uno"] wokwi-arduino-uno')).toBeVisible();
  return { errors, canvas: page.getByTestId("canvas") };
}

export const box = async (l: Locator) => {
  const b = await l.boundingBox();
  if (!b) throw new Error("not visible");
  return b;
};

export const center = async (l: Locator) => {
  const b = await box(l);
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};

/** Pixel position of a part, read from its inline style (canvas coordinates). */
export const partPos = (page: Page, id: string) =>
  page
    .locator(`[data-part="${id}"]`)
    .evaluate(
      (el: HTMLElement) =>
        [parseFloat(el.style.left), parseFloat(el.style.top)] as [number, number],
    );

export const scale = async (canvas: Locator) => Number(await canvas.getAttribute("data-scale"));
