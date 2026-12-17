/**
 * Robot actuators (T15.2): TB6612FNG, PCA9685 and the brushless ESC. Their pins sit on their
 * drawings, and with COMPILER_URL each starter example runs a compiled sketch that moves them
 * on the canvas.
 */
import { partDef } from "@iotsprout/circuit";
import { expect, test, type Page } from "@playwright/test";
import { openPlayground } from "./helpers";

async function run(page: Page, example: string) {
  const { errors } = await openPlayground(page);
  await page.getByLabel("Example").selectOption(example);
  await page.getByRole("button", { name: "Run" }).click();
  await expect(page.getByTestId("run-state")).toHaveText("Running", { timeout: 90_000 });
  return { errors, serial: page.getByTestId("serial") };
}

/** A live property of a drawn element. */
const prop = (page: Page, part: string, element: string, key: string) =>
  page
    .locator(`[data-part="${part}"] ${element}`)
    .evaluate((el, k) => (el as unknown as Record<string, unknown>)[k], key);

test("each actuator part's pin hotspots sit where its drawing puts the pins", async ({ page }) => {
  const { errors } = await openPlayground(page);
  for (const [example, parts] of [
    ["tb6612", { tb1: "tb6612" }],
    ["pca9685", { pca1: "pca9685" }],
    ["esc", { esc1: "esc" }],
  ] as const) {
    await page.getByLabel("Example").selectOption(example);
    for (const [id, type] of Object.entries(parts)) {
      const def = partDef(type);
      const art = await page
        .locator(`[data-part="${id}"] ${def.element} svg`)
        .first()
        .boundingBox();
      expect(art).not.toBeNull();
      const k = art!.width / def.width;
      for (const p of def.pins) {
        const dot = await page.locator(`[data-pin="${id}:${p.name}"]`).boundingBox();
        expect(
          Math.abs(dot!.x + dot!.width / 2 - (art!.x + p.x * k)),
          `${id}:${p.name}`,
        ).toBeLessThan(1);
        expect(
          Math.abs(dot!.y + dot!.height / 2 - (art!.y + p.y * k)),
          `${id}:${p.name}`,
        ).toBeLessThan(1);
      }
    }
  }
  expect(errors).toEqual([]);
});

test.describe("actuators in the run loop", () => {
  test.skip(!process.env.COMPILER_URL, "needs COMPILER_URL (the compiler service)");
  test.setTimeout(120_000);

  test("the TB6612FNG turns both motors, then spins one backward, then stands by", async ({
    page,
  }) => {
    const { errors, serial } = await run(page, "tb6612");
    const motor = "iotsprout-dc-motor";
    await expect(serial).toContainText("both forward", { timeout: 15_000 });
    await expect
      .poll(() => prop(page, "motorA", motor, "speed"), { timeout: 5000 })
      .toBe("+200 rpm");
    await expect
      .poll(async () => String(await prop(page, "motorB", motor, "speed")), { timeout: 5000 })
      .toMatch(/^\+(9\d|10\d) rpm$/);
    await expect(serial).toContainText("spin", { timeout: 5000 });
    await expect
      .poll(() => prop(page, "motorB", motor, "speed"), { timeout: 5000 })
      .toBe("-200 rpm");
    await expect(serial).toContainText("standby", { timeout: 5000 });
    await expect
      .poll(() => prop(page, "tb1", "iotsprout-tb6612", "standby"), { timeout: 5000 })
      .toBe(true);
    expect(errors).toEqual([]);
  });

  test("the PCA9685 runs at 50 Hz and turns its two servos opposite ways", async ({ page }) => {
    const { errors, serial } = await run(page, "pca9685");
    await expect(serial).toContainText("servo 0 at 90", { timeout: 15_000 });
    await expect
      .poll(() => prop(page, "pca1", "iotsprout-pca9685", "frequency"), { timeout: 5000 })
      .toBe("50 Hz");
    expect(await prop(page, "pca1", "iotsprout-pca9685", "led0")).toBe(true);
    await expect(serial).toContainText("servo 0 at 150", { timeout: 5000 });
    await expect
      .poll(async () => Number(await prop(page, "servo0", "wokwi-servo", "angle")), {
        timeout: 5000,
      })
      .toBeGreaterThan(110);
    expect(Number(await prop(page, "servo1", "wokwi-servo", "angle"))).toBeLessThan(70);
    expect(errors).toEqual([]);
  });

  test("the ESC arms, then the propeller turns with the throttle", async ({ page }) => {
    const { errors, serial } = await run(page, "esc");
    const el = "iotsprout-esc";
    await expect.poll(() => prop(page, "esc1", el, "state"), { timeout: 15_000 }).toBe("disarmed");
    await expect(serial).toContainText("armed", { timeout: 10_000 });
    await expect(serial).toContainText("throttle 30%", { timeout: 10_000 });
    await expect
      .poll(async () => String(await prop(page, "esc1", el, "throttle")), { timeout: 5000 })
      .toMatch(/^[1-6]0%$/);
    const a = Number(await prop(page, "esc1", el, "angle"));
    await expect.poll(async () => Number(await prop(page, "esc1", el, "angle"))).not.toBe(a);
    expect(String(await prop(page, "esc1", el, "rpm"))).toMatch(/^\d+ rpm$/);
    expect(errors).toEqual([]);
  });
});
