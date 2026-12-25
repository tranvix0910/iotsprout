/**
 * Every catalog part with a device model that has no starter example runs in the browser here
 * (T13.7): each test imports a project wired like a firmware fixture in packages/sim-core,
 * presses Run against the real compiler and checks what the part shows or what the sketch
 * prints. The ILI9341, DS1307, microSD, rotary encoder and dialer, sound, heart beat, MPU6050
 * and HX711 are here, plus the parallel and 20x4 LCDs, 7-segment, NeoPixel matrix, single
 * NeoPixel, biaxial stepper, PIR, gas and flame sensors, e-paper sizes and models on the Pico
 * (I2C, 1-wire and PIO) and Franzininho. Needs COMPILER_URL (see docs/SETUP.md).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { openPlayground } from "./helpers";

const FIXTURES = join(process.cwd(), "../../packages/sim-core/test/fixtures/");
const sketch = (name: string) => readFileSync(`${FIXTURES}${name}.ino`, "utf8");

const part = (id: string, type: string, x: number, y: number, props = {}) => ({
  id,
  type,
  x,
  y,
  rotation: 0,
  props,
});

/** A project on `board` with the board part at the top left and wires from "a:p b:q" specs. */
function project(
  code: string,
  parts: ReturnType<typeof part>[],
  wires: string[],
  board = "arduino-uno",
) {
  return {
    version: 1,
    board,
    parts: [part("uno", board, 20, 20), ...parts],
    wires: wires.map((spec, i) => {
      const [from, to] = spec.split(" ").map((end) => {
        const [p = "", pin = ""] = end.split(/:(.*)/s);
        return { part: p, pin };
      });
      return { id: `w${i}`, from, to, color: "green", points: [] };
    }),
    code,
  };
}

const pageErrors = new WeakMap<Page, string[]>();

/** Imports the project and runs it; a second call in a test stops the first in the same page. */
async function run(page: Page, p: ReturnType<typeof project>) {
  // Reloading would restore the saved draft, which may be on another board than the Uno.
  let errors = pageErrors.get(page);
  if (!errors) {
    errors = (await openPlayground(page)).errors;
    pageErrors.set(page, errors);
  } else await page.getByRole("button", { name: "Stop" }).click();
  await page.getByTestId("import-file").setInputFiles({
    name: "device.sprout.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(p)),
  });
  await expect(page.locator("[data-part]")).toHaveCount(p.parts.length);
  await page.getByRole("button", { name: "Run" }).click();
  await expect(page.getByTestId("run-state")).toHaveText("Running", { timeout: 200_000 });
  return { errors, serial: page.getByTestId("serial") };
}

/** Visible serial lines, trimmed. */
const lines = async (page: Page) =>
  (await page.getByTestId("serial").locator("[data-line]").allTextContents()).map((s) => s.trim());

/** Waits until one visible serial line matches `re` in full. */
const printed = (page: Page, re: RegExp, timeout = 5000) =>
  expect.poll(async () => (await lines(page)).some((l) => re.test(l)), { timeout }).toBe(true);

/** A real mouse press held for 200 ms on an element. */
async function clickHold(page: Page, target: Locator) {
  await target.scrollIntoViewIfNeeded();
  const b = await target.boundingBox();
  if (!b) throw new Error("not visible");
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(200);
  await page.mouse.up();
}

/** RGBA of one pixel of the canvas in an element's shadow root (wokwi) or light DOM (ours). */
const canvasPixel = (el: Locator, x: number, y: number) =>
  el.evaluate(
    (node, [px, py]) => {
      const c = (node.shadowRoot ?? node).querySelector("canvas")!;
      return [...c.getContext("2d")!.getImageData(px!, py!, 1, 1).data];
    },
    [x, y],
  );

const SEGMENTS = ["A", "B", "C", "D", "E", "F", "G", "DP"];
const sevenSeg = (type: string) =>
  [
    ...SEGMENTS.map((s, i) => part(`r${s}`, "resistor", 300 + i * 40, 300, { resistance: 220 })),
    part("disp", type, 320, 380),
  ] as ReturnType<typeof part>[];
const sevenSegWires = [
  ...SEGMENTS.flatMap((s, i) => [`uno:${i + 2} r${s}:1`, `r${s}:2 disp:${s}`]),
  "uno:10 disp:DIG1",
  "uno:11 disp:DIG2",
  "uno:12 disp:DIG3",
  "uno:13 disp:DIG4",
];

test.describe("device models without a starter example", () => {
  test.skip(!process.env.COMPILER_URL, "needs COMPILER_URL (the compiler service)");
  test.setTimeout(240_000);

  test("ILI9341: Adafruit_ILI9341 draws a red rectangle on the TFT", async ({ page }) => {
    const { errors, serial } = await run(
      page,
      project(
        sketch("ili9341"),
        [part("tft", "ili9341", 340, 0)],
        ["uno:10 tft:CS", "uno:9 tft:D/C", "uno:8 tft:RST", "uno:11 tft:MOSI", "uno:13 tft:SCK"],
      ),
    );
    await expect(serial).toContainText("ok", { timeout: 10_000 });
    const tft = page.locator('[data-part="tft"] wokwi-ili9341');
    await expect.poll(() => canvasPixel(tft, 20, 30), { timeout: 5000 }).toEqual([255, 0, 0, 255]);
    expect(await canvasPixel(tft, 100, 200)).toEqual([0, 0, 0, 255]);
    expect(errors).toEqual([]);
  });

  test("DS1307: RTClib finds the clock, sets it and reads it back each second", async ({
    page,
  }) => {
    const { errors, serial } = await run(
      page,
      project(
        sketch("ds1307"),
        [part("rtc", "ds1307", 340, 40, { initTime: "2026-03-01T12:00:00" })],
        ["uno:A4 rtc:SDA", "uno:A5 rtc:SCL", "rtc:5V uno:5V", "rtc:GND uno:GND.2"],
      ),
    );
    await expect(serial).toContainText("running", { timeout: 10_000 });
    await expect(serial).toContainText("2026-03-01 12:00:00 0");
    await expect(serial).toContainText("2026-12-31 23:59:59 4", { timeout: 10_000 });
    expect(errors).toEqual([]);
  });

  test("microSD: SdFat mounts the card and writes LOG.TXT", async ({ page }) => {
    // The sketch opens HELLO.TXT (absent on a fresh card), appends LOG.TXT and lists the card.
    const { errors, serial } = await run(
      page,
      project(
        sketch("microsd"),
        [part("sd", "microsd-card", 340, 40)],
        ["uno:10 sd:CS", "uno:11 sd:DI", "uno:12 sd:DO", "uno:13 sd:SCK", "sd:VCC uno:5V"],
      ),
    );
    await expect(serial).toContainText("done", { timeout: 15_000 });
    const out = await lines(page);
    expect(out[0]).toBe("16"); // FAT16
    expect(out).toContain("no HELLO.TXT");
    expect(out.some((l) => /^\d+ LOG\.TXT$/.test(l))).toBe(true);
    expect(errors).toEqual([]);
  });

  test("rotary encoder: turns on the canvas are counted, a press reads LOW", async ({ page }) => {
    const { errors, serial } = await run(
      page,
      project(
        sketch("rotary_encoder"),
        [part("enc", "rotary-encoder", 340, 60)],
        ["uno:2 enc:CLK", "uno:3 enc:DT", "uno:4 enc:SW", "enc:GND uno:GND.2", "enc:VCC uno:5V"],
      ),
    );
    const enc = page.locator('[data-part="enc"] wokwi-ky-040');
    const arrows = enc.locator(".arrow-container");
    await arrows.nth(1).click(); // clockwise
    await expect(serial).toContainText("1", { timeout: 5000 });
    await arrows.nth(0).click(); // counter-clockwise
    await arrows.nth(0).click();
    await expect.poll(() => lines(page), { timeout: 5000 }).toEqual(["1", "0", "-1"]);
    await clickHold(page, enc.locator(".handle"));
    await expect(serial).toContainText("pressed", { timeout: 5000 });
    expect(errors).toEqual([]);
  });

  test("rotary dialer: a dialled digit arrives as its pulse count", async ({ page }) => {
    const { errors } = await run(
      page,
      project(
        sketch("rotary_dialer"),
        [part("dial", "rotary-dialer", 340, 0)],
        ["uno:2 dial:DIAL", "uno:3 dial:PULSE", "dial:GND uno:GND.2"],
      ),
    );
    const dialer = page.locator('[data-part="dial"] wokwi-rotary-dialer');
    await dialer.evaluate((el) => (el as unknown as { dial(d: number): void }).dial(4));
    await expect.poll(() => lines(page), { timeout: 10_000 }).toEqual(["4"]);
    await dialer.evaluate((el) => (el as unknown as { dial(d: number): void }).dial(7));
    await expect.poll(() => lines(page), { timeout: 10_000 }).toEqual(["4", "7"]);
    expect(errors).toEqual([]);
  });

  test("sound sensor: loudness and pitch from the panel reach AOUT and DOUT", async ({ page }) => {
    const { errors } = await run(
      page,
      project(
        sketch("sound"),
        [part("mic", "big-sound-sensor", 340, 60, { level: 0, frequency: 1000 })],
        ["uno:A0 mic:AOUT", "uno:2 mic:DOUT", "mic:VCC uno:5V", "mic:GND uno:GND.2"],
      ),
    );
    // Silent: no swing and no pulses ("0 0"); loud at 200 Hz: a big swing and ~10 pulses in 50 ms.
    await printed(page, /^0 0$/, 5000);
    await page.locator('[data-part="mic"]').focus();
    await page.getByLabel(/^Pitch/).fill("200");
    await page.getByLabel(/^Loudness/).fill("0.6");
    await expect
      .poll(
        async () => {
          const [p2p, pulses] = ((await lines(page)).at(-2) ?? "").split(" ").map(Number);
          return p2p! > 500 && Math.abs(pulses! - 10) <= 1;
        },
        { timeout: 8000 },
      )
      .toBe(true);
    expect(errors).toEqual([]);
  });

  test("heart beat sensor: PulseSensor Playground reports the rate set in the panel", async ({
    page,
  }) => {
    const { errors } = await run(
      page,
      project(
        sketch("heartbeat"),
        [part("hb", "heart-beat-sensor", 340, 60, { bpm: 75 })],
        ["uno:A0 hb:OUT", "hb:VCC uno:5V", "hb:GND uno:GND.2"],
      ),
    );
    const near = (bpm: number) => async () =>
      Math.abs(Number((await lines(page)).at(-1)) - bpm) <= 3;
    await expect.poll(near(75), { timeout: 30_000 }).toBe(true);
    await page.locator('[data-part="hb"]').focus();
    await page.getByLabel(/^Heart rate/).fill("120");
    await expect.poll(near(120), { timeout: 30_000 }).toBe(true);
    expect(errors).toEqual([]);
  });

  test("MPU6050: acceleration and rotation from the panel reach Adafruit_MPU6050", async ({
    page,
  }) => {
    const { errors } = await run(
      page,
      project(
        sketch("mpu6050"),
        [part("imu", "mpu6050", 340, 60)],
        ["uno:A4 imu:SDA", "uno:A5 imu:SCL", "imu:VCC uno:5V", "imu:GND uno:GND.2"],
      ),
    );
    await printed(page, /^0\.00 0\.00 9\.81 0\.000 0\.000 0\.000 24\.0$/, 10_000);
    await page.locator('[data-part="imu"]').focus();
    await page.getByLabel(/^Acceleration X/).fill("0.5");
    await page.getByLabel(/^Rotation Z/).fill("90");
    await printed(page, /^4\.90 0\.00 9\.81 0\.000 0\.000 1\.571 24\.0$/, 10_000);
    expect(errors).toEqual([]);
  });

  test("HX711: the weight set in the panel moves the raw reading", async ({ page }) => {
    const { errors, serial } = await run(
      page,
      project(
        sketch("hx711"),
        [part("scale", "hx711", 340, 60, { load: 0 })],
        ["uno:3 scale:DT", "uno:2 scale:SCK", "scale:VCC uno:5V", "scale:GND uno:GND.2"],
      ),
    );
    await expect(serial).toContainText("ready", { timeout: 10_000 });
    const last = async () => Number((await lines(page)).at(-1));
    await expect.poll(last, { timeout: 5000 }).toBe(0);
    await page.locator('[data-part="scale"]').focus();
    await page.getByLabel(/^Weight/).fill("10");
    await expect.poll(last, { timeout: 5000 }).toBeGreaterThan(100_000);
    expect(errors).toEqual([]);
  });

  test("parallel LCDs: LiquidCrystal in 4-bit (16x2) and 8-bit (20x4) mode", async ({ page }) => {
    let { errors } = await run(
      page,
      project(
        sketch("lcd_parallel"),
        [part("lcd", "lcd1602", 340, 40)],
        [
          "uno:12 lcd:RS",
          "uno:11 lcd:E",
          "lcd:RW uno:GND.2",
          "uno:5 lcd:D4",
          "uno:4 lcd:D5",
          "uno:3 lcd:D6",
          "uno:2 lcd:D7",
        ],
      ),
    );
    const text = (sel: string) =>
      page.locator(sel).evaluate((el) => (el as unknown as { text: string }).text);
    await expect
      .poll(() => text('[data-part="lcd"] wokwi-lcd1602'), { timeout: 5000 })
      .toMatch(/^Parallel LCD {4}. 4-bit mode {4}$/);
    expect(errors).toEqual([]);

    ({ errors } = await run(
      page,
      project(
        sketch("lcd2004_parallel"),
        [part("lcd", "lcd2004", 340, 40)],
        [
          "uno:12 lcd:RS",
          "uno:11 lcd:E",
          ...[0, 1, 2, 3, 4, 5, 6, 7].map((d) => `uno:${d + 2} lcd:D${d}`),
        ],
      ),
    ));
    await expect
      .poll(async () => (await text('[data-part="lcd"] wokwi-lcd2004')).slice(60), {
        timeout: 5000,
      })
      .toBe("   Row 3 of a 20x4 !");
    expect(errors).toEqual([]);
  });

  test("LCD 20x4 over I2C: LiquidCrystal_I2C fills all four rows", async ({ page }) => {
    const { errors } = await run(
      page,
      project(
        sketch("lcd2004_i2c"),
        [part("lcd", "lcd2004-i2c", 340, 40)],
        ["uno:A4 lcd:SDA", "uno:A5 lcd:SCL", "lcd:VCC uno:5V", "lcd:GND uno:GND.2"],
      ),
    );
    const lcd = page.locator('[data-part="lcd"] wokwi-lcd2004');
    await expect(lcd).toHaveJSProperty("backlight", true, { timeout: 5000 });
    await expect
      .poll(() => lcd.evaluate((el) => (el as unknown as { text: string }).text.slice(40, 60)), {
        timeout: 5000,
      })
      .toBe("Third line          ");
    expect(errors).toEqual([]);
  });

  test("4-digit 7-segment displays show SevSeg's digits, common cathode and anode", async ({
    page,
  }) => {
    const shown = () =>
      page
        .locator('[data-part="disp"] wokwi-7segment')
        .evaluate((el) => (el as unknown as { values: number[] }).values.join(""));
    // 12.34 (cathode) and Ab-8 (anode), segments A–G then DP for each digit.
    for (const [type, code, want] of [
      ["7segment-4-cc", "sevseg_cc", "01100000" + "11011011" + "11110010" + "01100110"],
      ["7segment-4", "sevseg_ca", "11101110" + "00111110" + "00000010" + "11111110"],
    ] as const) {
      const { errors } = await run(page, project(sketch(code), sevenSeg(type), sevenSegWires));
      await expect.poll(shown, { timeout: 5000 }).toBe(want);
      expect(errors).toEqual([]);
    }
  });

  test("NeoPixel matrix and single NeoPixel show the colours Adafruit_NeoPixel sends", async ({
    page,
  }) => {
    let { errors } = await run(
      page,
      project(sketch("neopixel_matrix"), [part("m", "neopixel-matrix", 340, 20)], ["uno:6 m:DIN"]),
    );
    // Pixel 63 is (63, 192, 126): its glow is lit with green strongest.
    const lastGlow = () =>
      page.locator('[data-part="m"] wokwi-neopixel-matrix').evaluate((el) => {
        const glows = [...el.shadowRoot!.querySelectorAll<SVGElement>("[style*=fill]")];
        return glows.at(-1)?.style.fill ?? "";
      });
    await expect.poll(lastGlow, { timeout: 5000 }).toMatch(/^rgb\(\d+, 255, \d+\)$/);
    expect(errors).toEqual([]);

    // The neopixel fixture lights 4 pixels; one NeoPixel on D6 takes the first, then (1, 2, 3).
    ({ errors } = await run(
      page,
      project(sketch("neopixel"), [part("px", "neopixel", 340, 60)], ["uno:6 px:DIN"]),
    ));
    const px = page.locator('[data-part="px"] wokwi-neopixel');
    await expect
      .poll(() => px.evaluate((el) => (el as unknown as { b: number }).b), { timeout: 5000 })
      .toBeCloseTo(3 / 255, 4);
    expect(errors).toEqual([]);
  });

  test("biaxial stepper: the Stepper library turns both hands", async ({ page }) => {
    const { errors, serial } = await run(
      page,
      project(
        sketch("stepper"),
        [part("clock", "biaxial-stepper", 340, 0)],
        [
          "uno:8 clock:A1+",
          "uno:9 clock:A1-",
          "uno:10 clock:B1+",
          "uno:11 clock:B1-",
          "uno:4 clock:A2+",
          "uno:5 clock:A2-",
          "uno:6 clock:B2+",
          "uno:7 clock:B2-",
        ],
      ),
    );
    await expect(serial).toContainText("b", { timeout: 10_000 });
    const clock = page.locator('[data-part="clock"] wokwi-biaxial-stepper');
    // 70 steps of 200 forward, then 50 back: 126° and 270°.
    await expect(clock).toHaveJSProperty("outerHandAngle", 126, { timeout: 5000 });
    await expect(clock).toHaveJSProperty("innerHandAngle", 270, { timeout: 5000 });
    expect(errors).toEqual([]);
  });

  test("PIR: the panel's motion button drives OUT high for its delay time", async ({ page }) => {
    const { errors } = await run(
      page,
      project(
        sketch("pir"),
        [part("pir", "pir-motion-sensor", 340, 60, { delayTime: 1 })],
        ["uno:2 pir:OUT", "pir:VCC uno:5V", "pir:GND uno:GND.2"],
      ),
    );
    await page.locator('[data-part="pir"]').focus();
    await page.getByRole("button", { name: "Wave in front of it" }).click();
    await printed(page, /^H \d+$/, 5000);
    await printed(page, /^L \d+$/, 5000);
    const [h, l] = (await lines(page)).map((s) => Number(s.slice(2)));
    expect(Math.abs(l! - h! - 1000)).toBeLessThan(20);
    expect(errors).toEqual([]);
  });

  test("gas and flame sensors: the panel's sliders move AOUT and DOUT", async ({ page }) => {
    let { errors } = await run(
      page,
      project(
        sketch("gas_sensor"),
        [part("gas", "gas-sensor", 340, 60)],
        ["uno:A0 gas:AOUT", "uno:2 gas:DOUT", "gas:VCC uno:5V", "gas:GND uno:GND.2"],
      ),
    );
    await printed(page, / ok$/, 5000);
    await page.locator('[data-part="gas"]').focus();
    await page.getByRole("slider", { name: /^Gas \(/ }).fill("9000");
    await printed(page, / GAS$/, 5000);
    expect(errors).toEqual([]);

    ({ errors } = await run(
      page,
      project(
        sketch("sensor_module"),
        [part("f", "flame-sensor", 340, 60)],
        ["uno:A0 f:AOUT", "uno:2 f:DOUT", "f:VCC uno:5V", "f:GND uno:GND.2"],
      ),
    ));
    await printed(page, /^1023 1$/, 5000);
    await page.locator('[data-part="f"]').focus();
    await page.getByRole("slider", { name: /^Flame \(/ }).fill("0.8");
    await printed(page, new RegExp(`^${Math.round(0.2 * 1023)} 0$`));
    expect(errors).toEqual([]);
  });

  test("models on the Pico: a DS1307 on GP4/GP5 and a DHT22 on GP2", async ({ page }) => {
    let { errors, serial } = await run(
      page,
      project(
        sketch("pico/ds1307"),
        [part("rtc", "ds1307", 340, 40, { initTime: "2026-03-01T12:00:00" })],
        ["uno:GP4 rtc:SDA", "uno:GP5 rtc:SCL", "rtc:5V uno:VSYS", "rtc:GND uno:GND.1"],
        "pi-pico",
      ),
    );
    await expect(serial).toContainText("2026-03-01 12:00:00 0", { timeout: 15_000 });
    expect(errors).toEqual([]);

    ({ errors, serial } = await run(
      page,
      project(
        sketch("pico/dht22"),
        [part("dht", "dht22", 340, 40, { temperature: 18, humidity: 70 })],
        ["uno:GP2 dht:SDA", "dht:VCC uno:3V3", "dht:GND uno:GND.1"],
        "pi-pico",
      ),
    ));
    await expect(serial).toContainText("T=18.0 H=70.0", { timeout: 15_000 });
    await page.locator('[data-part="dht"]').focus();
    await page.getByLabel(/^Temperature/).fill("33");
    await expect(serial).toContainText("T=33.0 H=70.0", { timeout: 15_000 });
    expect(errors).toEqual([]);
  });

  test("PIO on the Pico: a NeoPixel ring, a servo and a buzzer", async ({ page }) => {
    const code = `#include <Adafruit_NeoPixel.h>
#include <Servo.h>
Adafruit_NeoPixel ring(16, 2, NEO_GRB + NEO_KHZ800);
Servo servo;
void setup() {
  ring.begin();
  servo.attach(3, 544, 2400); // Arduino-Pico defaults to 1000-2000 us
  servo.write(135);
  tone(4, 440);
}
void loop() {
  ring.setPixelColor(0, ring.Color(255, 0, 0));
  ring.setPixelColor(15, ring.Color(0, 0, 255));
  ring.show();
  delay(100);
}
`;
    const { errors } = await run(
      page,
      project(
        code,
        [
          part("ring", "led-ring", 200, 20),
          part("sv", "servo", 200, 260),
          part("bz", "buzzer", 420, 20),
        ],
        [
          "uno:GP2 ring:DIN",
          "ring:VCC uno:VBUS",
          "ring:GND uno:GND.1",
          "uno:GP3 sv:PWM",
          "sv:V+ uno:VBUS",
          "sv:GND uno:GND.2",
          "uno:GP4 bz:2",
          "bz:1 uno:GND.3",
        ],
        "pi-pico",
      ),
    );
    const fills = () =>
      page
        .locator('[data-part="ring"] wokwi-led-ring')
        .evaluate((el) =>
          [...el.shadowRoot!.querySelectorAll<SVGElement>("[class*=pixel], circle")]
            .map((c) => c.style.fill)
            .filter((f) => f && f !== "rgb(0, 0, 0)"),
        );
    await expect.poll(async () => new Set(await fills()).size, { timeout: 5000 }).toBe(2);
    const read = (id: string, tag: string, name: string) =>
      page
        .locator(`[data-part="${id}"] ${tag}`)
        .evaluate((el, n) => (el as unknown as Record<string, unknown>)[n], name);
    await expect
      .poll(async () => Math.round(Number(await read("sv", "wokwi-servo", "angle"))))
      .toBeGreaterThan(132);
    expect(Number(await read("sv", "wokwi-servo", "angle"))).toBeLessThan(138);
    await expect.poll(() => read("bz", "wokwi-buzzer", "hasSignal")).toBe(true);
    expect(errors).toEqual([]);
  });

  test("models on the Franzininho: an HC-SR04 on PB3/PB4 and a NeoPixel ring on PB2", async ({
    page,
  }) => {
    let { errors } = await run(
      page,
      project(
        sketch("attiny85/hcsr04"),
        [part("sonar", "hc-sr04", 340, 40, { distance: 100 })],
        ["uno:PB3 sonar:TRIG", "uno:PB4 sonar:ECHO", "sonar:VCC uno:VCC.1", "sonar:GND uno:GND.1"],
        "franzininho",
      ),
    );
    // 100 cm is 5831 µs there and back.
    await printed(page, /^58[0-6]\d$/, 10_000);
    expect(errors).toEqual([]);

    ({ errors } = await run(
      page,
      project(
        sketch("attiny85/neopixel"),
        [part("ring", "led-ring", 340, 40, { pixels: 4 })],
        ["uno:PB2 ring:DIN", "ring:VCC uno:VCC.1", "ring:GND uno:GND.1"],
        "franzininho",
      ),
    ));
    const fills = () =>
      page
        .locator('[data-part="ring"] wokwi-led-ring')
        .evaluate((el) =>
          [...el.shadowRoot!.querySelectorAll<SVGElement>("[class*=pixel], circle")]
            .map((c) => c.style.fill)
            .filter((f) => f && f !== "rgb(0, 0, 0)"),
        );
    await expect.poll(async () => new Set(await fills()).size, { timeout: 5000 }).toBe(4);
    expect(errors).toEqual([]);
  });

  test("stepper motor: the starter example turns the shaft both ways", async ({ page }) => {
    const { errors } = await openPlayground(page);
    await page.getByLabel("Example").selectOption("stepper");
    await page.getByRole("button", { name: "Run" }).click();
    await expect(page.getByTestId("run-state")).toHaveText("Running", { timeout: 200_000 });
    const motor = page.locator('[data-part="motor1"] wokwi-stepper-motor');
    const angles = await motor.evaluate((el) => {
      const seen = new Set<number>();
      const t = setInterval(() => seen.add((el as unknown as { angle: number }).angle), 20);
      return new Promise<number[]>((r) => setTimeout(() => (clearInterval(t), r([...seen])), 3000));
    });
    expect(angles.length).toBeGreaterThan(10);
    expect(errors).toEqual([]);
  });

  test("relay: Blink on the coil switches a lamp on the NO contact", async ({ page }) => {
    const { errors } = await run(
      page,
      project(
        `void setup() { pinMode(13, OUTPUT); }
void loop() { digitalWrite(13, HIGH); delay(400); digitalWrite(13, LOW); delay(400); }
`,
        [
          part("k", "relay", 340, 60),
          part("r", "resistor", 460, 200, { resistance: 220 }),
          part("led", "led", 520, 140, { color: "red" }),
        ],
        [
          "uno:13 k:COIL1",
          "k:COIL2 uno:GND.1",
          "uno:5V k:P1",
          "k:NO1 r:1",
          "r:2 led:A",
          "led:C uno:GND.2",
        ],
      ),
    );
    const seen = await page.evaluate(() => {
      const led = document.querySelector('[data-part="led"] wokwi-led') as unknown as {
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
    expect(seen).toEqual(["false/false", "true/true"]);
    expect(errors).toEqual([]);
  });

  test("4x3 membrane keypad: keys reach the Keypad library", async ({ page }) => {
    const code = sketch("keypad")
      .replace("const byte COLS = 4;", "const byte COLS = 3;")
      .replace(
        /char keys\[ROWS\]\[COLS\] = \{[\s\S]*?\n\};/,
        "char keys[ROWS][COLS] = {{'1', '2', '3'}, {'4', '5', '6'}, {'7', '8', '9'}, {'*', '0', '#'}};",
      )
      .replace("byte colPins[COLS] = {5, 4, 3, 2};", "byte colPins[COLS] = {5, 4, 3};");
    const { errors } = await run(
      page,
      project(
        code,
        [part("kp", "membrane-keypad-4x3", 330, -120, { columns: "3", connector: true })],
        [
          "kp:R1 uno:9",
          "kp:R2 uno:8",
          "kp:R3 uno:7",
          "kp:R4 uno:6",
          "kp:C1 uno:5",
          "kp:C2 uno:4",
          "kp:C3 uno:3",
        ],
      ),
    );
    const keypad = page.locator('[data-part="kp"] wokwi-membrane-keypad');
    for (const key of ["6", "#"]) {
      await clickHold(page, keypad.locator(`[data-key-name="${key}"]`));
      await expect.poll(() => lines(page), { timeout: 5000 }).toContain(key);
    }
    expect(errors).toEqual([]);
  });

  for (const [type, size] of [
    ["epaper-154", "1.54"],
    ["epaper-213", "2.13"],
  ] as const)
    test(`e-paper ${size}": the SSD1680 sketch's circle shows after its refresh`, async ({
      page,
    }) => {
      const { errors, serial } = await run(
        page,
        project(
          sketch("epaper"),
          [part("epd", type, 330, 0, { size })],
          [
            "epd:VCC uno:5V",
            "epd:GND uno:GND.2",
            "epd:DIN uno:11",
            "epd:CLK uno:13",
            "epd:CS uno:10",
            "epd:DC uno:9",
            "epd:RST uno:8",
            "epd:BUSY uno:7",
          ],
        ),
      );
      await expect(serial).toContainText("Refreshed 1", { timeout: 15_000 });
      const epd = page.locator(`[data-part="epd"] iotsprout-${type}`);
      // The filled circle at (64, 140) is ink; the corner is white paper.
      await expect
        .poll(async () => (await canvasPixel(epd, 64, 140))[0], { timeout: 5000 })
        .toBe(0);
      expect((await canvasPixel(epd, 5, 5))[0]).toBe(255);
      expect(errors).toEqual([]);
    });
});
