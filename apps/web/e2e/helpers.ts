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

/** Replaces the sketch in the editor, typing it like a user. */
export async function typeCode(page: Page, code: string) {
  await page.getByTestId("code-editor").locator(".view-lines").click();
  // Monaco picks shortcuts from the user agent; the Desktop Chrome profile is not a Mac.
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Delete");
  await page.keyboard.insertText(code);
  // Auto-close leaves brackets after the cursor.
  await page.keyboard.press("Control+Shift+End");
  await page.keyboard.press("Delete");
  // Auto-indent may change whitespace; the code itself must be what was typed.
  const strip = (s: string) => s.replace(/\s+/g, "");
  await expect
    .poll(async () => strip(await page.locator(".monaco-editor .view-lines").innerText()))
    .toBe(strip(code));
}
