/**
 * DC motor, L298N and 28BYJ-48 + ULN2003: their pins sit on their drawings, and with
 * COMPILER_URL each starter example runs a compiled sketch that turns the motors on the canvas.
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

/** A live property of a drawn module element. */
const prop = (page: Page, part: string, element: string, key: string) =>
  page
    .locator(`[data-part="${part}"] ${element}`)
    .evaluate((el, k) => (el as unknown as Record<string, unknown>)[k], key);

test("each motor part's pin hotspots sit where its drawing puts the pins", async ({ page }) => {
  const { errors } = await openPlayground(page);
  for (const [example, parts] of [
    ["dc-motor", { motor1: "dc-motor" }],
    ["l298n", { drv1: "l298n", motorA: "dc-motor", motorB: "dc-motor" }],
    ["uln2003", { step1: "uln2003-stepper" }],
  ] as const) {
    await page.getByLabel("Example").selectOption(example);
    for (const [id, type] of Object.entries(parts)) {
      const host = page.locator(`[data-part="${id}"]`);
      const def = partDef(type);
      const art = await host.locator(`${def.element} svg`).first().boundingBox();
      expect(art).not.toBeNull();
      const k = art!.width / def.width;
      for (const p of def.pins) {
        const dot = await page.locator(`[data-pin="${id}:${p.name}"]`).boundingBox();
        const cx = dot!.x + dot!.width / 2;
        const cy = dot!.y + dot!.height / 2;
        expect(Math.abs(cx - (art!.x + p.x * k)), `${id}:${p.name} x`).toBeLessThan(1);
        expect(Math.abs(cy - (art!.y + p.y * k)), `${id}:${p.name} y`).toBeLessThan(1);
      }
    }
  }
  expect(errors).toEqual([]);
});

test.describe("motors in the run loop", () => {
  test.skip(!process.env.COMPILER_URL, "needs COMPILER_URL (the compiler service)");
  test.setTimeout(120_000);

  test("the DC motor spins with the L293D, at half speed with PWM 128, then backward", async ({
    page,
  }) => {
    const { errors, serial } = await run(page, "dc-motor");
    const el = "iotsprout-dc-motor";
    await expect(serial).toContainText("forward 255", { timeout: 15_000 });
    await expect.poll(() => prop(page, "motor1", el, "speed"), { timeout: 5000 }).toBe("+200 rpm");
    // The shaft is drawn turning.
    const a = Number(await prop(page, "motor1", el, "angle"));
    await expect.poll(async () => Number(await prop(page, "motor1", el, "angle"))).not.toBe(a);
    await expect(serial).toContainText("forward 128", { timeout: 5000 });
    await expect
      .poll(async () => String(await prop(page, "motor1", el, "speed")), { timeout: 5000 })
      .toMatch(/^\+(9\d|10\d) rpm$/);
    await expect(serial).toContainText("backward 255", { timeout: 5000 });
    await expect.poll(() => prop(page, "motor1", el, "speed"), { timeout: 5000 }).toBe("-200 rpm");
    expect(errors).toEqual([]);
  });

  test("the L298N runs motor A at the ENA duty and motor B through its jumper", async ({
    page,
  }) => {
    const { errors, serial } = await run(page, "l298n");
    const el = "iotsprout-dc-motor";
    await expect(serial).toContainText("A forward 64", { timeout: 15_000 });
    await expect
      .poll(async () => String(await prop(page, "motorA", el, "speed")), { timeout: 5000 })
      .toMatch(/^\+(4\d|5\d) rpm$/);
    expect(await prop(page, "motorB", el, "speed")).toBe("+200 rpm");
    expect(await prop(page, "drv1", "iotsprout-l298n", "power")).toBe(true);
    expect(await prop(page, "drv1", "iotsprout-l298n", "enaJumper")).toBe(false);
    await expect(serial).toContainText("both backward", { timeout: 10_000 });
    await expect.poll(() => prop(page, "motorB", el, "speed"), { timeout: 5000 }).toBe("-200 rpm");
    expect(errors).toEqual([]);
  });

  test("the 28BYJ-48 turns, its shaft drawn moving and two coil LEDs lit", async ({ page }) => {
    const { errors, serial } = await run(page, "uln2003");
    const el = "iotsprout-uln2003-stepper";
    await expect(serial).toContainText("full steps: one turn forward", { timeout: 15_000 });
    await expect
      .poll(async () => Number(await prop(page, "step1", el, "angle")), { timeout: 10_000 })
      .toBeGreaterThan(20);
    const leds = await Promise.all(
      ["ledA", "ledB", "ledC", "ledD"].map((k) => prop(page, "step1", el, k)),
    );
    expect(leds.filter(Boolean)).toHaveLength(2);
    // The rotated shaft in the drawing follows the angle.
    const transform = await page
      .locator(`[data-part="step1"] ${el} [data-rotate="angle"]`)
      .getAttribute("transform");
    expect(transform).toMatch(/^rotate\((?!0 )/);
    expect(errors).toEqual([]);
  });
});
