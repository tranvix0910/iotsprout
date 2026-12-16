/**
 * Logic parts and breadboards in the playground (T14.1 step B): every one can be placed and is
 * drawn, and with COMPILER_URL a 74HC04 plugged into a breadboard inverts a pin the sketch
 * blinks, lighting an LED wired from the breadboard.
 */
import { LOGIC_PARTS } from "@iotsprout/circuit";
import { expect, test } from "@playwright/test";
import { openPlayground } from "./helpers";

test("every logic part and breadboard can be placed from the palette and is drawn", async ({
  page,
}) => {
  const { errors } = await openPlayground(page);
  await page.getByLabel("Example").selectOption("new");
  for (const heading of ["Logic", "Wiring"])
    await expect(page.getByRole("group", { name: heading })).toBeVisible();
  const box = page.getByRole("combobox", { name: "Search parts" });
  let count = 1;
  for (const def of LOGIC_PARTS) {
    await box.fill(def.type);
    await expect(page.getByRole("option").first()).toHaveAttribute("data-palette", def.type);
    await box.press("Enter");
    count++;
    await expect(page.locator("[data-part]")).toHaveCount(count);
    const placed = page.locator("[data-part]").last().locator(def.element);
    const svg = placed.locator("svg");
    await expect(svg).toBeVisible();
    await expect(placed).toHaveAttribute("aria-label", def.label);
    // Drawn at the definition's size (14-pin chips 40 px tall, 4-input gates 60, junction 20).
    await expect(svg).toHaveAttribute("width", String(def.width));
    await expect(svg).toHaveAttribute("height", String(def.height));
    const shape = await svg.boundingBox();
    expect(Math.abs(shape!.width / shape!.height - def.width / def.height)).toBeLessThan(0.02);
  }
  expect(errors).toEqual([]);
});

const part = (id: string, type: string, x: number, y: number, props = {}) => ({
  id,
  type,
  x,
  y,
  rotation: 0,
  props,
});
const wire = (id: string, from: string, to: string) => {
  const [a, b] = [from.split(":"), to.split(":")];
  return { id, from: { part: a[0], pin: a[1] }, to: { part: b[0], pin: b[1] }, color: "green" };
};

// Mini breadboard at (300, 300): column c is x = 310 + 10c, row e is y = 350, row f y = 380.
// The 74HC04 at (400, 350) has pin 14 (VCC) in e10, pin 1 (1A) in f10 and pin 7 (GND) in f16.
const inverterProject = {
  version: 1,
  board: "arduino-uno",
  parts: [
    part("uno", "arduino-uno", 20, 20),
    part("bb", "breadboard-mini", 300, 300),
    part("u1", "74hc04", 400, 350),
    part("r1", "resistor", 560, 420, { resistance: 220 }),
    part("led1", "led", 650, 380, { color: "red" }),
  ],
  wires: [
    wire("w1", "uno:5V", "bb:a10"),
    wire("w2", "uno:GND.1", "bb:j16"),
    wire("w3", "uno:13", "bb:j10"),
    wire("w4", "bb:j11", "r1:1"),
    wire("w5", "r1:2", "led1:A"),
    wire("w6", "led1:C", "uno:GND.2"),
  ],
  code: `void setup() {
  pinMode(13, OUTPUT);
}

void loop() {
  digitalWrite(13, HIGH);
  delay(400);
  digitalWrite(13, LOW);
  delay(400);
}
`,
};

test("a 74HC04 on a breadboard inverts D13: the LED is lit while the board LED is off", async ({
  page,
}) => {
  test.skip(!process.env.COMPILER_URL, "needs COMPILER_URL (the compiler service)");
  test.setTimeout(120_000);
  const { errors } = await openPlayground(page);
  await page.getByTestId("import-file").setInputFiles({
    name: "inverter.sprout.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(inverterProject)),
  });
  await expect(page.locator("[data-part]")).toHaveCount(5);
  await page.getByRole("button", { name: "Run" }).click();
  await expect(page.getByTestId("run-state")).toHaveText("Running", { timeout: 90_000 });
  const seen = await page.evaluate(() => {
    const led = document.querySelector('[data-part="led1"] wokwi-led') as unknown as {
      value: boolean;
    };
    const uno = document.querySelector('[data-part="uno"] wokwi-arduino-uno') as unknown as {
      led13: boolean;
    };
    const states = new Set<string>();
    return new Promise<string[]>((resolve) => {
      const t = setInterval(() => states.add(`${!!led.value}/${!!uno.led13}`), 20);
      setTimeout(() => (clearInterval(t), resolve([...states].sort())), 2500);
    });
  });
  expect(seen).toEqual(["false/true", "true/false"]);
  expect(errors).toEqual([]);
});
