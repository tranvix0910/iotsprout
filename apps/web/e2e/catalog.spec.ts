/**
 * The whole catalog on the canvas: palette search and keyboard placement (T12.9), the board
 * picker, and device models in the run loop (needs COMPILER_URL, see docs/SETUP.md).
 */
import { PARTS } from "@iotsprout/circuit";
import { expect, test } from "@playwright/test";
import { openPlayground } from "./helpers";

/** A real mouse press held for 200 ms, like a learner's click. */
async function clickHold(
  page: import("@playwright/test").Page,
  target: import("@playwright/test").Locator,
) {
  await target.scrollIntoViewIfNeeded();
  const b = await target.boundingBox();
  if (!b) throw new Error("not visible");
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(200);
  await page.mouse.up();
}

const search = (page: import("@playwright/test").Page) =>
  page.getByRole("combobox", { name: "Search parts" });

test("the palette lists every part by group and filters as you type", async ({ page }) => {
  const { errors } = await openPlayground(page);
  const placeable = Object.values(PARTS).filter((d) => !d.board);
  await expect(page.locator("[data-palette]")).toHaveCount(placeable.length);
  for (const heading of ["Output", "Input", "Sensors", "Displays", "Motors", "Communication"])
    await expect(page.getByRole("group", { name: heading })).toBeVisible();

  await search(page).fill("lcd");
  await expect(page.locator("[data-palette]")).toHaveCount(4);
  await expect(page.getByRole("group", { name: "Displays" })).toBeVisible();
  await expect(page.getByRole("group", { name: "Sensors" })).toHaveCount(0);
  await search(page).fill("lcd i2c");
  await expect(page.locator("[data-palette]")).toHaveCount(2);
  await search(page).fill("temperature");
  await expect(page.locator('[data-palette="dht22"]')).toBeVisible();
  await expect(page.locator('[data-palette="ntc-temperature-sensor"]')).toBeVisible();
  await search(page).fill("no such part");
  await expect(page.getByText("No parts match")).toBeVisible();
  await search(page).press("Escape");
  await expect(page.locator("[data-palette]")).toHaveCount(placeable.length);
  expect(errors).toEqual([]);
});

test("every part's drawing starts at its box, so wires meet the pins", async ({ page }) => {
  await openPlayground(page);
  // The drawing is the element's first visible child (its <svg>, or light-DOM markup);
  // an offset here moves the art away from the pin positions in packages/circuit.
  const off = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('[data-part-element^="palette-"]')].flatMap((el) => {
      const host = el.getBoundingClientRect();
      const k = host.width / parseFloat(el.style.width);
      const art = [...(el.shadowRoot?.children ?? el.children)].find(
        (c) => c.tagName !== "STYLE" && c.tagName !== "INPUT",
      );
      if (!art) return [];
      const box = art.getBoundingClientRect();
      const dx = (box.x - host.x) / k;
      const dy = (box.y - host.y) / k;
      return Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5
        ? [`${el.dataset.partElement} dx=${dx.toFixed(2)} dy=${dy.toFixed(2)}`]
        : [];
    }),
  );
  expect(off).toEqual([]);
});

test("arrow keys and Enter place the highlighted part", async ({ page }) => {
  const { errors } = await openPlayground(page);
  await page.getByLabel("Example").selectOption("new");
  await expect(page.locator("[data-part]")).toHaveCount(1);
  const box = search(page);
  await box.fill("sensor");
  const options = page.getByRole("option");
  await expect(options.first()).toHaveAttribute("aria-selected", "true");
  await box.press("ArrowDown");
  await box.press("ArrowDown");
  const third = await options.nth(2).getAttribute("data-palette");
  await expect(options.nth(2)).toHaveAttribute("aria-selected", "true");
  await expect(box).toHaveAttribute(
    "aria-activedescendant",
    (await options.nth(2).getAttribute("id"))!,
  );
  await box.press("Enter");
  await expect(page.locator("[data-part]")).toHaveCount(2);
  const placed = page.locator("[data-part]").nth(1);
  await expect(placed.locator(PARTS[third!]!.element)).toBeVisible();
  // Up goes back; Home and End jump; focus stays in the box so typing continues.
  await box.press("End");
  await box.press("ArrowUp");
  await box.press("Home");
  await box.press("Enter");
  await expect(page.locator("[data-part]")).toHaveCount(3);
  await expect(box).toBeFocused();
  expect(errors).toEqual([]);
});

test("the board picker swaps the board and keeps wires its header has", async ({ page }) => {
  const { errors } = await openPlayground(page);
  await page.getByLabel("Example").selectOption("blink");
  await expect(page.locator("[data-wire]")).toHaveCount(3);
  await page.getByLabel("Board", { exact: true }).selectOption("arduino-mega");
  await expect(page.locator('[data-part="uno"] wokwi-arduino-mega')).toBeVisible();
  await expect(page.locator("[data-wire]")).toHaveCount(3);
  await page.getByLabel("Board", { exact: true }).selectOption("nano-rp2040-connect");
  await expect(page.locator('[data-part="uno"] wokwi-nano-rp2040-connect')).toBeVisible();
  // The Connect's header says "D13", not "13", so that wire goes.
  await expect(page.locator("[data-wire]")).toHaveCount(2);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(page.locator('[data-part="uno"] wokwi-arduino-mega')).toBeVisible();
  expect(errors).toEqual([]);
});

test.describe("device models in the run loop", () => {
  test.skip(!process.env.COMPILER_URL, "needs COMPILER_URL (the compiler service)");
  test.setTimeout(120_000);
  const COMPILE = { timeout: 90_000 };

  test("the LCD shows the sketch's text", async ({ page }) => {
    const { errors } = await openPlayground(page);
    await page.getByLabel("Example").selectOption("lcd");
    await page.getByRole("button", { name: "Run" }).click();
    await expect(page.getByTestId("run-state")).toHaveText("Running", COMPILE);
    const lcd = page.locator('[data-part="lcd1"] wokwi-lcd1602');
    await expect(lcd).toHaveJSProperty("backlight", true, { timeout: 5000 });
    await expect
      .poll(() => lcd.evaluate((el) => (el as unknown as { text: string }).text), {
        timeout: 5000,
      })
      .toMatch(/^Hello, IoTSprout\s*Uptime: \d+ s/);
    expect(errors).toEqual([]);
  });

  test("the OLED and the NeoPixel ring draw what the sketch sends", async ({ page }) => {
    const { errors } = await openPlayground(page);
    await page.getByLabel("Example").selectOption("oled");
    await page.getByRole("button", { name: "Run" }).click();
    await expect(page.getByTestId("run-state")).toHaveText("Running", COMPILE);
    const oled = page.locator('[data-part="oled1"] wokwi-ssd1306');
    // Lit pixels in the element's canvas: the filled circle's centre is white, a corner is not.
    const pixel = (x: number, y: number) =>
      oled.evaluate(
        (el, [px, py]) => {
          const c = el.shadowRoot!.querySelector("canvas")!;
          return c.getContext("2d")!.getImageData(px!, py!, 1, 1).data[0];
        },
        [x, y],
      );
    await expect.poll(() => pixel(96, 40), { timeout: 5000 }).toBe(255);
    expect(await pixel(127, 0)).toBe(0);

    await page.getByRole("button", { name: "Stop" }).click();
    await page.getByLabel("Example").selectOption("neopixel");
    await page.getByRole("button", { name: "Run" }).click();
    await expect(page.getByTestId("run-state")).toHaveText("Running", COMPILE);
    const fills = () =>
      page
        .locator('[data-part="ring1"] wokwi-led-ring')
        .evaluate((el) =>
          [...el.shadowRoot!.querySelectorAll<SVGElement>("[class*=pixel], circle")]
            .map((c) => c.style.fill)
            .filter((f) => f && f !== "rgb(0, 0, 0)"),
        );
    await expect
      .poll(async () => new Set(await fills()).size, { timeout: 5000 })
      .toBeGreaterThan(8);
    expect(errors).toEqual([]);
  });

  test("keys pressed on the keypad reach the Keypad library", async ({ page }) => {
    const { errors } = await openPlayground(page);
    await page.getByLabel("Example").selectOption("keypad");
    await page.getByRole("button", { name: "Run" }).click();
    await expect(page.getByTestId("run-state")).toHaveText("Running", COMPILE);
    const serial = page.getByTestId("serial");
    await expect(serial).toContainText("Press a key", { timeout: 5000 });
    const keypad = page.locator('[data-part="kp1"] wokwi-membrane-keypad');
    for (const key of ["4", "B"]) {
      await clickHold(page, keypad.locator(`[data-key-name="${key}"]`));
      await expect(serial).toContainText(`Key: ${key}`, { timeout: 5000 });
    }
    // Pressing keys while running operates the part; it does not drag it.
    await expect(page.locator('[data-part="kp1"]')).toHaveCSS("left", "330px");
    expect(errors).toEqual([]);
  });

  test("the IR remote's buttons reach IRremote through the receiver", async ({ page }) => {
    const { errors } = await openPlayground(page);
    await page.getByLabel("Example").selectOption("ir-remote");
    await page.getByRole("button", { name: "Run" }).click();
    await expect(page.getByTestId("run-state")).toHaveText("Running", COMPILE);
    const serial = page.getByTestId("serial");
    await expect(serial).toContainText("Point the remote", { timeout: 5000 });
    const remote = page.locator('[data-part="remote1"] wokwi-ir-remote');
    await clickHold(page, remote.locator('use[data-btn="power"]'));
    await expect(serial).toContainText("Command: 0xA2", { timeout: 5000 });
    expect(errors).toEqual([]);
  });

  test("a DHT22 value set in the properties panel reaches the running sketch", async ({ page }) => {
    const { errors } = await openPlayground(page);
    await page.getByLabel("Example").selectOption("dht22");
    await page.getByRole("button", { name: "Run" }).click();
    await expect(page.getByTestId("run-state")).toHaveText("Running", COMPILE);
    const serial = page.getByTestId("serial");
    await expect(serial).toContainText("Temperature: 24.0 C", { timeout: 8000 });
    await page.locator('[data-part="dht1"]').focus();
    await page.getByLabel(/^Temperature/).fill("31");
    await expect(serial).toContainText("Temperature: 31.0 C", { timeout: 8000 });
    expect(errors).toEqual([]);
  });

  test("the HC-SR04 distance set on the canvas gives the matching echo", async ({ page }) => {
    const { errors } = await openPlayground(page);
    await page.getByLabel("Example").selectOption("ultrasonic");
    await page.getByRole("button", { name: "Run" }).click();
    await expect(page.getByTestId("run-state")).toHaveText("Running", COMPILE);
    const serial = page.getByTestId("serial");
    await expect(serial).toContainText(/Distance: (99|100|101) cm/, { timeout: 5000 });
    await page.locator('[data-part="sonar1"]').focus();
    await page.getByLabel(/^Distance/).fill("250");
    await expect(serial).toContainText(/Distance: (249|250|251) cm/, { timeout: 5000 });
    expect(errors).toEqual([]);
  });

  test("the Pico example runs on the RP2040 and blinks its LEDs", async ({ page }) => {
    const { errors } = await openPlayground(page);
    await page.getByLabel("Example").selectOption("pico-blink");
    await expect(page.getByLabel("Board", { exact: true })).toHaveValue("nano-rp2040-connect");
    await page.getByRole("button", { name: "Run" }).click();
    await expect(page.getByTestId("run-state")).toHaveText("Running", COMPILE);
    const led = page.locator('[data-part="led1"] wokwi-led');
    await expect(led).toHaveJSProperty("value", true, { timeout: 5000 });
    await expect(led).toHaveJSProperty("value", false, { timeout: 5000 });
    const board = page.locator('[data-part="uno"] wokwi-nano-rp2040-connect');
    await expect(board).toHaveJSProperty("ledBuiltIn", true, { timeout: 5000 });
    await expect(page.getByTestId("serial")).toContainText("on", { timeout: 5000 });
    expect(errors).toEqual([]);
  });
});
