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

/** Runs the L293D example while the page records each motor 1 speed label it draws. */
async function openAndWatchL293d(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __speeds: string[] };
    w.__speeds = [];
    new MutationObserver(() => {
      const label = document.querySelector('[data-part="hb1"] [data-text="motor1Speed"]');
      const text = label?.textContent ?? "";
      if (text && w.__speeds.at(-1) !== text) w.__speeds.push(text);
    }).observe(document, { subtree: true, childList: true, characterData: true });
  });
  return run(page, "l293d");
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

  test("the BMP280's temperature and pressure set in the panel reach the sketch", async ({
    page,
  }) => {
    const { errors, serial } = await run(page, "bmp280");
    await expect(serial).toContainText("Temperature: 22.00 C  Pressure: 1013.25 hPa", {
      timeout: 8000,
    });
    await page.locator('[data-part="bmp1"]').focus();
    await page.getByLabel(/^Temperature/).fill("30");
    await page.getByRole("slider", { name: /^Pressure \(/ }).fill("950");
    await expect(serial).toContainText("Temperature: 30.00 C  Pressure: 950.00 hPa", {
      timeout: 8000,
    });
    expect(errors).toEqual([]);
  });

  test("the photodiode's light level changes AO, DO and its LED", async ({ page }) => {
    const { errors, serial } = await run(page, "photodiode");
    await expect(serial).toContainText(/Light: (29\d|30\d) lux \(0\.7\d V\) dark/, {
      timeout: 8000,
    });
    await page.locator('[data-part="pd1"]').focus();
    await page.getByLabel(/^Light/).fill("1500");
    await expect(serial).toContainText(/Light: 1(49|50)\d lux \(3\.5\d V\) bright/, {
      timeout: 8000,
    });
    const pd = page.locator('[data-part="pd1"] iotsprout-photodiode-module');
    await expect(pd).toHaveJSProperty("ledSignal", true, { timeout: 5000 });
    expect(errors).toEqual([]);
  });

  test("the DHT11 reports whole numbers set in the panel", async ({ page }) => {
    const { errors, serial } = await run(page, "dht11");
    await expect(serial).toContainText("Temperature: 24 C  Humidity: 40 %", { timeout: 10_000 });
    await page.locator('[data-part="dht1"]').focus();
    await page.getByLabel(/^Temperature/).fill("37");
    await page.getByLabel(/^Humidity/).fill("75");
    await expect(serial).toContainText("Temperature: 37 C  Humidity: 75 %", { timeout: 10_000 });
    expect(errors).toEqual([]);
  });

  test("the DS18B20 answers on the 1-Wire bus with the panel's temperature", async ({ page }) => {
    const { errors, serial } = await run(page, "ds18b20");
    await expect(serial).toContainText("Sensors found: 1", { timeout: 10_000 });
    await expect(serial).toContainText("Temperature: 22.00 C", { timeout: 10_000 });
    await page.locator('[data-part="ds1"]').focus();
    await page.getByLabel(/^Temperature/).fill("-12.5");
    await expect(serial).toContainText("Temperature: -12.50 C", { timeout: 10_000 });
    expect(errors).toEqual([]);
  });

  test("the soil moisture slider changes the reading", async ({ page }) => {
    const { errors, serial } = await run(page, "soil-moisture");
    await expect(serial).toContainText(/Moisture: (29|30|31) %/, { timeout: 8000 });
    await page.locator('[data-part="soil1"]').focus();
    await page.getByLabel(/^Moisture/).fill("80");
    await expect(serial).toContainText(/Moisture: (79|80|81) %/, { timeout: 8000 });
    await page.getByLabel(/^Moisture/).fill("5");
    await expect(serial).toContainText("water me!", { timeout: 8000 });
    expect(errors).toEqual([]);
  });

  test("tapping the TTP223's pad on the canvas toggles the LED", async ({ page }) => {
    const { errors, serial } = await run(page, "ttp223");
    const pad = page.locator('[data-part="touch1"] [data-press]');
    const touch = page.locator('[data-part="touch1"] iotsprout-ttp223');
    await pad.hover();
    await page.mouse.down();
    await expect(touch).toHaveJSProperty("ledSignal", true, { timeout: 5000 });
    await page.mouse.up();
    await expect(serial).toContainText("Touched: LED on", { timeout: 5000 });
    await expect(touch).toHaveJSProperty("ledSignal", false, { timeout: 5000 });
    await pad.click();
    await expect(serial).toContainText("Touched: LED off", { timeout: 5000 });
    // The pad is a named button for assistive tech and works from the keyboard.
    await page.getByRole("button", { name: "Touch pad" }).focus();
    await page.keyboard.press("Space");
    await expect(serial).toContainText(/LED off[\s\S]*Touched: LED on/, { timeout: 5000 });
    expect(errors).toEqual([]);
  });

  test("moving the line under another sensor changes the outputs and LEDs", async ({ page }) => {
    const { errors, serial } = await run(page, "line-sensor");
    await expect(serial).toContainText("010 straight", { timeout: 8000 });
    const tracker = page.locator('[data-part="line1"] iotsprout-line-sensor');
    await expect(tracker).toHaveJSProperty("ledSignal2", false, { timeout: 5000 });
    await page.locator('[data-part="line1"]').focus();
    await page.getByLabel("Line under sensor 2").uncheck();
    await page.getByLabel("Line under sensor 1").check();
    await expect(serial).toContainText("100 turn left", { timeout: 8000 });
    await expect(tracker).toHaveJSProperty("ledSignal1", false, { timeout: 5000 });
    await expect(tracker).toHaveJSProperty("ledSignal2", true, { timeout: 5000 });
    expect(errors).toEqual([]);
  });

  test("a GPS position set in the panel arrives as NMEA and is printed", async ({ page }) => {
    const { errors, serial } = await run(page, "gps");
    await expect(serial).toContainText(/Lat: 48\.858\d\d Lon: 2\.294\d\d Alt: 35\.0 m Sats: 8/, {
      timeout: 8000,
    });
    await page.locator('[data-part="gps1"]').focus();
    await page.getByLabel(/^Latitude/).fill("-33.8688");
    await expect(serial).toContainText(/Lat: -33\.868\d\d Lon: 2\.294/, { timeout: 8000 });
    await page.getByLabel("Satellite fix").uncheck();
    await expect(serial).toContainText("No fix", { timeout: 8000 });
    expect(errors).toEqual([]);
  });

  test("the DS3231 ticks, reports its temperature and fires alarm 1", async ({ page }) => {
    const { errors, serial } = await run(page, "ds3231");
    await expect(serial).toContainText(/\d\d:\d\d:\d\d {2}25\.00 C/, { timeout: 8000 });
    await expect(serial).toContainText("Alarm!", { timeout: 15_000 });
    expect(errors).toEqual([]);
  });

  test.describe("DS3231 clock at start", () => {
    // A zone far from the compiler's (UTC), so the sketch's compile time cannot pass for it.
    test.use({ timezoneId: "Asia/Saigon" });
    const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
    const firstTime = async (serial: Locator) => {
      await expect(serial).toContainText(/\d\d:\d\d:\d\d {2}/, { timeout: 8000 });
      return /(\d\d:\d\d):\d\d {2}/.exec((await serial.textContent()) ?? "")![1]!;
    };
    const browserNow = (page: Page) => page.evaluate(() => new Date().toTimeString().slice(0, 5));
    const near = (a: string, b: string) =>
      Math.min(Math.abs(minutes(a) - minutes(b)), 1440 - Math.abs(minutes(a) - minutes(b))) <= 1;

    test("with the battery kept, the sketch shows this computer's clock", async ({ page }) => {
      const { errors, serial } = await run(page, "ds3231");
      expect(near(await firstTime(serial), await browserNow(page))).toBe(true);
      expect(errors).toEqual([]);
    });

    test("'No battery (fresh chip)' makes lostPower() true, so the sketch sets its own time", async ({
      page,
    }) => {
      const { errors } = await openPlayground(page);
      await page.getByLabel("Example").selectOption("ds3231");
      await page.locator('[data-part="rtc1"]').click();
      const start = page.getByLabel("Clock at start");
      await expect(start).toHaveValue("now");
      await start.selectOption({ label: "No battery (fresh chip)" });
      await expect(start).toHaveValue("none");
      await page.getByRole("button", { name: "Run" }).click();
      await expect(page.getByTestId("run-state")).toHaveText("Running", { timeout: 90_000 });
      // adjust(__DATE__, __TIME__): the compile time, in the compiler's zone, not the browser's.
      const shown = await firstTime(page.getByTestId("serial"));
      expect(near(shown, await browserNow(page))).toBe(false);
      expect(errors).toEqual([]);
    });
  });

  test("the A4988 turns the motor shaft on STEP pulses", async ({ page }) => {
    const { errors, serial } = await run(page, "a4988");
    await expect(serial).toContainText("forward one turn", { timeout: 8000 });
    const drv = page.locator('[data-part="drv1"] iotsprout-a4988');
    await expect(drv).toHaveJSProperty("driving", true, { timeout: 5000 });
    await expect(drv).toHaveJSProperty("mode", "full step");
    // The shaft moves away from 0° while the sketch steps.
    await expect
      .poll(() => drv.evaluate((el) => Number((el as unknown as { angle: number }).angle)), {
        timeout: 5000,
      })
      .toBeGreaterThan(10);
    expect(errors).toEqual([]);
  });

  test("the L293D runs motor 1 at the PWM speed and reverses it", async ({ page }) => {
    const { errors, serial } = await openAndWatchL293d(page);
    // Every speed label the drawing showed, recorded in the page so none is missed.
    const seen = () =>
      page.evaluate(() => (window as unknown as { __speeds: string[] }).__speeds ?? []);
    await expect(serial).toContainText("forward 255", { timeout: 15_000 });
    await expect.poll(seen, { timeout: 10_000 }).toContain("+100%");
    await expect(serial).toContainText("backward 255", { timeout: 15_000 });
    await expect.poll(seen, { timeout: 10_000 }).toContain("-100%");
    // Partial PWM duty shows a partial speed on the way up.
    expect((await seen()).some((v) => /^\+[1-9]\d?%$/.test(v))).toBe(true);
    const hb = page.locator('[data-part="hb1"] iotsprout-l293d');
    expect(await hb.evaluate((el) => (el as unknown as { motor2Speed: string }).motor2Speed)).toBe(
      "0%",
    );
    expect(errors).toEqual([]);
  });

  test("the relay module switches each LED through its NO contact", async ({ page }) => {
    const { errors, serial } = await run(page, "relay-module");
    const relay = page.locator('[data-part="relay1"] iotsprout-relay-module-2');
    const led1 = page.locator('[data-part="led1"] wokwi-led');
    const led2 = page.locator('[data-part="led2"] wokwi-led');
    await expect(serial).toContainText("relay 1 on", { timeout: 8000 });
    await expect(relay).toHaveJSProperty("energized1", true, { timeout: 5000 });
    await expect(led1).toHaveJSProperty("value", true);
    await expect(serial).toContainText("relay 2 on", { timeout: 8000 });
    await expect(relay).toHaveJSProperty("energized2", true, { timeout: 5000 });
    await expect(led2).toHaveJSProperty("value", true);
    await expect(led1).toHaveJSProperty("value", false);
    expect(errors).toEqual([]);
  });
});

/** RGB of a pixel in a drawn module's display canvas. */
const screenRgb = (el: Locator, x: number, y: number) =>
  el.evaluate(
    (node, [px, py]) => {
      const c = node.querySelector("canvas")!;
      return [...c.getContext("2d")!.getImageData(px!, py!, 1, 1).data.slice(0, 3)];
    },
    [x, y],
  );

test.describe("more e-paper panels in the run loop", () => {
  test.skip(!process.env.COMPILER_URL, "needs COMPILER_URL (the compiler service)");
  test.setTimeout(150_000);

  // Canvas colours of the pixel codes (EPAPER_INK in moduleElements.ts).
  const BLACK = [0, 0, 0];
  const WHITE = [255, 255, 255];
  const RED = [200, 30, 30];
  const cases: [string, string, [number, number, number[]][]][] = [
    [
      "epaper-213-bwr",
      "epaper-213-bwr",
      [
        [61, 125, BLACK],
        [61, 30, RED],
        [5, 5, WHITE],
      ],
    ],
    [
      "epaper-290-bwr",
      "epaper-290-bwr",
      [
        [64, 148, BLACK],
        [64, 30, RED],
        [5, 5, WHITE],
      ],
    ],
    [
      "epaper-420",
      "epaper-420",
      [
        [200, 150, BLACK],
        [200, 0, BLACK],
        [5, 5, WHITE],
      ],
    ],
    [
      "epaper-750",
      "epaper-750",
      [
        [400, 240, BLACK],
        [100, 100, WHITE],
      ],
    ],
    [
      "epaper-565",
      "epaper-565",
      [
        [30, 200, BLACK],
        [110, 200, WHITE],
        [190, 200, [30, 140, 70]],
        [270, 200, [40, 70, 180]],
        [350, 200, RED],
        [430, 200, [235, 200, 40]],
        [510, 200, [235, 120, 30]],
      ],
    ],
  ];
  for (const [example, type, pixels] of cases)
    test(`${example} shows its picture after the refresh starts`, async ({ page }) => {
      const { errors, serial } = await run(page, example);
      const epd = page.locator(`[data-part="epd1"] iotsprout-${type}`);
      await expect(serial).toContainText("Refreshing", { timeout: 60_000 });
      for (const [x, y, rgb] of pixels)
        await expect.poll(() => screenRgb(epd, x, y), { timeout: 10_000 }).toEqual(rgb);
      expect(errors).toEqual([]);
    });

  test("the 7.5 inch panel's partial refresh fills the corner and keeps the rest", async ({
    page,
  }) => {
    const { errors, serial } = await run(page, "epaper-750");
    const epd = page.locator('[data-part="epd1"] iotsprout-epaper-750');
    await expect(serial).toContainText("Partial", { timeout: 60_000 });
    await expect.poll(() => screenRgb(epd, 32, 32), { timeout: 5000 }).toEqual([0, 0, 0]);
    expect(await screenRgb(epd, 70, 70)).toEqual([255, 255, 255]);
    expect(await screenRgb(epd, 400, 240)).toEqual([0, 0, 0]);
    expect(errors).toEqual([]);
  });
});

test.describe("displays and RFID in the run loop", () => {
  test.skip(!process.env.COMPILER_URL, "needs COMPILER_URL (the compiler service)");
  test.setTimeout(120_000);

  test("the MAX7219 matrix lights the smiley's LEDs", async ({ page }) => {
    const { errors, serial } = await run(page, "max7219-matrix");
    await expect(serial).toContainText("smiley", { timeout: 15_000 });
    const mx = page.locator('[data-part="mx1"] iotsprout-max7219-matrix');
    // Row 0 is ..####..: LED (2, 0) lit bright red, (0, 0) an unlit LED.
    await expect.poll(() => screenRgb(mx, 2, 0), { timeout: 5000 }).not.toEqual([58, 16, 16]);
    expect((await screenRgb(mx, 2, 0))[0]).toBeGreaterThan(150);
    expect(await screenRgb(mx, 0, 0)).toEqual([58, 16, 16]);
    expect(errors).toEqual([]);
  });

  test("the 4-in-1 matrix scrolls text across its modules", async ({ page }) => {
    const { errors } = await run(page, "max7219-matrix-4");
    const mx = page.locator('[data-part="mx1"] iotsprout-max7219-matrix-4');
    const litColumns = () =>
      mx.evaluate((node) => {
        const c = node.querySelector("canvas")!;
        const d = c.getContext("2d")!.getImageData(0, 0, 32, 8).data;
        const cols = new Set<number>();
        for (let i = 0; i < 32 * 8; i++) if (d[i * 4]! > 100) cols.add(i % 32);
        return [...cols];
      });
    // The text enters on the right and later reaches the leftmost module.
    await expect
      .poll(async () => (await litColumns()).some((c) => c >= 24), { timeout: 10_000 })
      .toBe(true);
    await expect
      .poll(async () => (await litColumns()).some((c) => c < 8), { timeout: 10_000 })
      .toBe(true);
    expect(errors).toEqual([]);
  });

  test("the TM1637 shows the seconds and blinks its colon", async ({ page }) => {
    const { errors, serial } = await run(page, "tm1637");
    await expect(serial).toContainText("time 2", { timeout: 15_000 });
    const disp = page.locator('[data-part="disp1"] iotsprout-tm1637');
    // The first digit is 0: segments a–f lit, g dark.
    await expect(disp).toHaveJSProperty("s00", true);
    await expect(disp).toHaveJSProperty("s06", false);
    await expect(disp).toHaveJSProperty("colon", true, { timeout: 3000 });
    await expect(disp).toHaveJSProperty("colon", false, { timeout: 3000 });
    expect(errors).toEqual([]);
  });

  test("the RC522 reads the card once it is presented, with the UID set in the panel", async ({
    page,
  }) => {
    const { errors, serial } = await run(page, "mfrc522");
    await expect(serial).toContainText("Present a card", { timeout: 15_000 });
    await page.locator('[data-part="rfid1"]').click();
    await page.getByLabel("Card UID (4 hex bytes)").fill("12 34 56 78");
    await page.getByLabel("Card on the reader").check();
    await expect(serial).toContainText("Card UID: 12 34 56 78", { timeout: 10_000 });
    await expect(serial).toContainText("Block 4: Hello, IoT!");
    const reader = page.locator('[data-part="rfid1"] iotsprout-mfrc522');
    await expect(reader).toHaveJSProperty("card", true);
    await expect(reader).toHaveJSProperty("uid", "12 34 56 78");
    expect(errors).toEqual([]);
  });
});
