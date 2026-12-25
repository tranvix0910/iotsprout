/**
 * The whole run loop against the real compiler: the dev server's /api/compile forwards to
 * COMPILER_URL (see docs/SETUP.md). Skipped when it is not set.
 */
import { expect, test } from "@playwright/test";
import { box, openPlayground, typeCode } from "./helpers";

test.skip(!process.env.COMPILER_URL, "needs COMPILER_URL (the compiler service)");
// The first compile of a sketch takes several seconds.
test.setTimeout(90_000);
const COMPILE = { timeout: 60_000 };

const BLINK = `void setup() {
  pinMode(13, OUTPUT);
}

void loop() {
  digitalWrite(13, HIGH);
  delay(500);
  digitalWrite(13, LOW);
  delay(500);
}
`;

test("a new visitor wires an LED, writes Blink, runs it and sees the LED blink", async ({
  page,
}) => {
  const { canvas, errors } = await openPlayground(page);
  await page.getByLabel("Example").selectOption("new");
  await expect(page.locator("[data-part]")).toHaveCount(1); // just the Uno

  const c = await box(canvas);
  await page.locator('[data-palette="resistor"]').dragTo(canvas, {
    targetPosition: { x: c.width - 260, y: 60 },
  });
  await page.locator('[data-palette="led"]').dragTo(canvas, {
    targetPosition: { x: c.width - 100, y: 60 },
  });
  await expect(page.locator('[data-part="led1"] wokwi-led')).toBeVisible();

  const connect = async (from: string, to: string) => {
    await page.locator(`[data-pin="${from}"]`).click();
    await page.locator(`[data-pin="${to}"]`).click();
  };
  await connect("uno:13", "resistor1:1");
  await connect("resistor1:2", "led1:A");
  await connect("led1:C", "uno:GND.1");
  await expect(page.locator("[data-wire]")).toHaveCount(3);
  await expect(page.getByText("No problems found.")).toBeVisible();

  await typeCode(page, BLINK);
  // Hold the compile reply until the "compiling" state has been seen (cached compiles are fast).
  let release = () => {};
  const held = new Promise<void>((r) => (release = r));
  await page.route("/api/compile", async (route) => {
    const res = await route.fetch();
    await held;
    await route.fulfill({ response: res });
  });
  await page.getByRole("button", { name: "Run" }).click();
  await expect(page.getByTestId("run-state")).toHaveAttribute("data-state", "compiling");
  await expect(page.getByRole("button", { name: "Stop" })).toBeVisible();
  release();
  await expect(page.getByTestId("run-state")).toHaveText("Running", COMPILE);
  const led = page.locator('[data-part="led1"] wokwi-led');
  await expect(led).toHaveJSProperty("value", true, { timeout: 3000 });
  await expect(led).toHaveJSProperty("value", false, { timeout: 3000 });
  await expect(led).toHaveJSProperty("value", true, { timeout: 3000 });

  await page.getByRole("button", { name: "Stop" }).click();
  await expect(page.getByTestId("run-state")).toHaveText("Stopped");
  await expect(led).toHaveJSProperty("value", false);
  expect(errors).toEqual([]);
});

test("compile errors show as squiggles and in the problems list", async ({ page }) => {
  const { errors } = await openPlayground(page);
  await typeCode(page, "void setup() {\n  pinMod(13, OUTPUT);\n}\n\nvoid loop() {}\n");
  await page.getByRole("button", { name: "Run" }).click();
  const state = page.getByTestId("run-state");
  await expect(state).toHaveAttribute("data-state", "compile-error", COMPILE);
  await expect(state).toContainText("Compile failed");

  const problems = page.getByTestId("problems");
  await expect(problems).toContainText("sketch.ino:2:");
  await expect(problems).toContainText("'pinMod' was not declared");
  const squiggle = page.locator(".monaco-editor .squiggly-error");
  await expect(squiggle).toHaveCount(1);
  // The squiggle sits on line 2, under "pinMod".
  const line2 = page.locator(".monaco-editor .view-line").nth(1);
  const [sq, l2] = [await box(squiggle), await box(line2)];
  expect(sq.y + sq.height / 2).toBeGreaterThan(l2.y);
  expect(sq.y + sq.height / 2).toBeLessThan(l2.y + l2.height);

  // Picking a problem puts the cursor on its line.
  await problems.getByRole("button").first().click();
  // The cursor is at the reported line and column; editing clears the stale squiggles.
  await page.keyboard.insertText("e");
  await expect(line2).toContainText("epinMod(13");
  await expect(page.locator(".monaco-editor .squiggly-error")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("the serial monitor streams, sends input and clears; the plotter draws numbers", async ({
  page,
}) => {
  const { errors } = await openPlayground(page);
  await page.getByLabel("Example").selectOption("serial");
  await page.getByRole("button", { name: "Run" }).click();
  await expect(page.getByTestId("run-state")).toHaveText("Running", COMPILE);
  const serial = page.getByTestId("serial");
  await expect(serial).toContainText("Hello from IoTSprout!");
  await expect(serial).toContainText("count = 1");

  const input = page.getByLabel("Send to the board");
  await input.fill("hi there");
  await input.press("Enter");
  await expect(serial).toContainText("You sent: hi there");

  await page.getByRole("button", { name: "Clear" }).click();
  await expect(serial).not.toContainText("Hello from IoTSprout!");
  await expect(serial).toContainText("count =", { timeout: 3000 }); // still streaming

  await page.getByRole("button", { name: "Stop" }).click();
  await page.getByLabel("Example").selectOption("potentiometer");
  await page.getByRole("button", { name: "Run" }).click();
  await expect(page.getByTestId("run-state")).toHaveText("Running", COMPILE);
  await page.getByRole("tab", { name: "Serial plotter" }).click();
  const plotter = page.getByTestId("plotter");
  await expect(plotter).toHaveAttribute("data-series", "1");
  await expect
    .poll(async () => Number(await plotter.getAttribute("data-samples")))
    .toBeGreaterThan(5);
  expect(errors).toEqual([]);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("the circuit comes first; parts, code and output are one tap away", async ({ page }) => {
    const { canvas, errors } = await openPlayground(page);
    const show = (name: string) =>
      page.getByRole("group", { name: "Show" }).getByRole("button", { name }).click();
    await expect(page.getByRole("button", { name: "Run", exact: true })).toBeInViewport();
    await expect(canvas).toBeInViewport({ ratio: 0.9 });
    await expect(page.getByLabel("Search parts")).toBeHidden();

    // Adding a part goes back to the circuit, where it can be opened again for its properties.
    await show("Parts");
    await expect(canvas).toBeHidden();
    await page.locator('[data-palette="buzzer"]').click();
    await expect(page.locator('[data-part^="buzzer"]')).toBeVisible();
    await page.getByRole("button", { name: "Properties", exact: true }).click();
    await expect(page.getByRole("heading", { name: /Buzzer/ })).toBeInViewport();

    await show("Code");
    await expect(page.getByTestId("code-editor")).toBeInViewport({ ratio: 0.9 });
    await show("Output");
    await expect(page.getByTestId("serial")).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    expect(errors).toEqual([]);
  });
});
