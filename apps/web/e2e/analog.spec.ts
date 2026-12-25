/**
 * Analog parts in the playground (T14.2 step B): every one can be placed and is drawn, the
 * properties panel offers value presets, and with COMPILER_URL three circuits run: an NPN
 * switch driving an LED, Blink into an RC network read back on A0, and a 7805 regulator
 * powering an LED and a divider into A0.
 */
import { ANALOG_PART_DEFS } from "@iotsprout/circuit";
import { expect, test, type Page } from "@playwright/test";
import { openPlayground } from "./helpers";

test("every analog part can be placed from the palette and is drawn", async ({ page }) => {
  const { errors } = await openPlayground(page);
  await page.getByLabel("Example").selectOption("new");
  await expect(page.getByRole("group", { name: "Analog" })).toBeVisible();
  const box = page.getByRole("combobox", { name: "Search parts" });
  let count = 1;
  for (const def of ANALOG_PART_DEFS) {
    await box.fill(def.type);
    await expect(page.getByRole("option").first()).toHaveAttribute("data-palette", def.type);
    await box.press("Enter");
    count++;
    await expect(page.locator("[data-part]")).toHaveCount(count);
    const placed = page.locator("[data-part]").last().locator(def.element);
    await expect(placed.locator("svg")).toBeVisible();
    await expect(placed).toHaveAttribute("aria-label", def.label);
  }
  expect(errors).toEqual([]);
});

test("an electrolytic capacitor's value is picked from presets and drawn", async ({ page }) => {
  const { errors } = await openPlayground(page);
  await page.getByLabel("Example").selectOption("new");
  const box = page.getByRole("combobox", { name: "Search parts" });
  await box.fill("capacitor-electrolytic");
  await box.press("Enter");
  const cap = page.locator("[data-part]").last().locator("iotsprout-analog-capacitor-electrolytic");
  await expect(cap.locator("svg")).toContainText("100µF");
  await page.getByLabel("Capacitance", { exact: true }).selectOption({ label: "470µF" });
  await expect(cap.locator("svg")).toContainText("470µF");
  expect(errors).toEqual([]);
});

test("the pickers offer 22 kΩ and 1 MΩ resistors and a 22 pF ceramic capacitor", async ({
  page,
}) => {
  const { errors } = await openPlayground(page);
  await page.locator('[data-part="r1"]').click();
  for (const label of ["22 kΩ", "1 MΩ"]) {
    await page.getByLabel("Resistance", { exact: true }).selectOption({ label });
    await expect(page.getByLabel("Resistance", { exact: true })).toHaveValue(
      label === "22 kΩ" ? "22000" : "1000000",
    );
  }
  await page.getByLabel("Example").selectOption("new");
  const box = page.getByRole("combobox", { name: "Search parts" });
  await box.fill("capacitor-ceramic");
  await box.press("Enter");
  const cap = page.locator("[data-part]").last().locator("iotsprout-analog-capacitor-ceramic");
  await page.getByLabel("Capacitance", { exact: true }).selectOption({ label: "22pF" });
  await expect(cap.locator("svg")).toContainText("22pF");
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
const project = (parts: unknown[], wires: [string, string][], code: string) => ({
  version: 1,
  board: "arduino-uno",
  parts: [part("uno", "arduino-uno", 20, 20), ...parts],
  wires: wires.map(([a, b], i) => wire(`w${i}`, a, b)),
  code,
});

test("a value that is not in the picker can be typed, as 33n or 4k7", async ({ page }) => {
  const { errors } = await openPlayground(page);
  await page.locator('[data-part="r1"]').click();
  const other = page.getByLabel("Other value for resistance");
  await other.fill("5k6");
  await other.press("Enter");
  await expect(page.getByLabel("Resistance", { exact: true })).toHaveValue("5600");
  await other.fill("abc");
  await other.press("Enter");
  await expect(page.getByRole("alert").filter({ hasText: "Not a value" })).toBeVisible();
  await expect(page.getByLabel("Resistance", { exact: true })).toHaveValue("5600");
  await other.fill("-5");
  await other.press("Enter");
  await expect(page.getByRole("alert").filter({ hasText: "Not a value" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("the circuit check shows an analog part the solver cannot use", async ({ page }) => {
  const { errors } = await openPlayground(page);
  const p = project(
    [
      part("r1", "resistor", 400, 80, { resistance: 1000 }),
      part("c1", "capacitor-ceramic", 500, 80, { capacitance: 0 }),
    ],
    [
      ["uno:5V", "r1:1"],
      ["r1:2", "c1:1"],
      ["c1:2", "uno:GND.1"],
    ],
    "void setup() {}\nvoid loop() {}\n",
  );
  await page.getByTestId("import-file").setInputFiles({
    name: "bad-cap.sprout.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(p)),
  });
  await expect(page.getByTestId("warnings")).toContainText(
    "The analog circuit could not be solved: c1: capacitance",
  );
  expect(errors).toEqual([]);
});

async function runProject(page: Page, name: string, p: ReturnType<typeof project>) {
  const { errors } = await openPlayground(page);
  await page.getByTestId("import-file").setInputFiles({
    name: `${name}.sprout.json`,
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(p)),
  });
  await expect(page.locator("[data-part]")).toHaveCount(p.parts.length);
  await page.getByRole("button", { name: "Run" }).click();
  await expect(page.getByTestId("run-state")).toHaveText("Running", { timeout: 90_000 });
  return errors;
}

/** Numbers on the serial monitor's visible lines (it only renders the rows in view). */
const printed = async (page: Page) =>
  (await page.getByTestId("serial").locator("[data-line]").allTextContents())
    .map((s) => s.trim())
    .filter((s) => /^\d+$/.test(s))
    .map(Number);

test.describe("analog circuits run", () => {
  test.skip(!process.env.COMPILER_URL, "needs COMPILER_URL (the compiler service)");
  test.setTimeout(120_000);

  test("an NPN transistor switched by D13 lights the LED on its collector", async ({ page }) => {
    const errors = await runProject(
      page,
      "npn-switch",
      project(
        [
          part("r1", "resistor", 400, 80, { resistance: 220 }),
          part("led1", "led", 500, 60, { color: "red" }),
          part("q1", "bjt-2n2222", 520, 200),
          part("rb", "resistor", 400, 260, { resistance: 1000 }),
        ],
        [
          ["uno:5V", "r1:1"],
          ["r1:2", "led1:A"],
          ["led1:C", "q1:C"],
          ["q1:E", "uno:GND.1"],
          ["uno:13", "rb:1"],
          ["rb:2", "q1:B"],
        ],
        `void setup() {
  pinMode(13, OUTPUT);
}

void loop() {
  digitalWrite(13, HIGH);
  delay(400);
  digitalWrite(13, LOW);
  delay(400);
}
`,
      ),
    );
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
    expect(seen).toEqual(["false/false", "true/true"]);
    expect(errors).toEqual([]);
  });

  test("meters read a PWM pin's average voltage and current, and blank when stopped", async ({
    page,
  }) => {
    const errors = await runProject(
      page,
      "meters",
      project(
        [
          part("am", "ammeter", 400, 40),
          part("vm", "voltmeter", 520, 40),
          part("r1", "resistor", 400, 260, { resistance: 1000 }),
        ],
        [
          ["uno:9", "am:A"],
          ["am:COM", "r1:1"],
          ["r1:2", "uno:GND.1"],
          ["vm:V", "r1:1"],
          ["vm:COM", "uno:GND.1"],
        ],
        `void setup() {
  analogWrite(9, 128);
}

void loop() {}
`,
      ),
    );
    const volts = page.locator('[data-part="vm"] iotsprout-analog-voltmeter svg');
    const amps = page.locator('[data-part="am"] iotsprout-analog-ammeter svg');
    // 50 % of 5 V, less the pin's 25 Ω: 2.44 V and 2.44 mA.
    await expect(volts).toContainText(/2\.4\d V/);
    await expect(amps).toContainText(/2\.4\d mA/);
    await page.getByRole("button", { name: "Stop" }).click();
    await expect(volts).toContainText("----");
    expect(errors).toEqual([]);
  });

  test("Blink into an RC network: A0 charges and discharges along the curve", async ({ page }) => {
    // D9 → 10 kΩ → A0 with 10 µF to GND: τ = 0.1 s, D9 toggles every 300 ms.
    const errors = await runProject(
      page,
      "rc-blink",
      project(
        [
          part("r1", "resistor", 400, 80, { resistance: 10000 }),
          part("c1", "capacitor-electrolytic", 520, 120, { capacitance: 10e-6 }),
        ],
        [
          ["uno:9", "r1:1"],
          ["r1:2", "uno:A0"],
          ["uno:A0", "c1:+"],
          ["c1:-", "uno:GND.1"],
        ],
        `void setup() {
  Serial.begin(115200);
  pinMode(9, OUTPUT);
}

void loop() {
  digitalWrite(9, (millis() / 300) % 2);
  Serial.println(analogRead(A0));
  delay(10);
}
`,
      ),
    );
    const reads: number[] = [];
    await expect
      .poll(
        async () => {
          reads.push(...(await printed(page)));
          return [
            reads.some((r) => r < 100),
            reads.some((r) => r > 300 && r < 700),
            reads.some((r) => r > 920),
          ];
        },
        { timeout: 15_000 },
      )
      .toEqual([true, true, true]);
    expect(errors).toEqual([]);
  });

  test("a 7805 on a 9 V battery powers an LED and reads 512 through a divider", async ({
    page,
  }) => {
    const errors = await runProject(
      page,
      "regulator",
      project(
        [
          part("bat", "battery-9v", 380, 40),
          part("u1", "regulator-7805", 460, 40),
          part("r1", "resistor", 540, 120, { resistance: 10000 }),
          part("r2", "resistor", 540, 180, { resistance: 10000 }),
          part("r3", "resistor", 540, 240, { resistance: 220 }),
          part("led1", "led", 640, 220, { color: "green" }),
        ],
        [
          ["bat:+", "u1:IN"],
          ["bat:-", "u1:GND"],
          ["u1:GND", "uno:GND.1"],
          ["u1:OUT", "r1:1"],
          ["r1:2", "r2:1"],
          ["r2:2", "uno:GND.2"],
          ["r1:2", "uno:A0"],
          ["u1:OUT", "r3:1"],
          ["r3:2", "led1:A"],
          ["led1:C", "uno:GND.3"],
        ],
        `void setup() {
  Serial.begin(115200);
}

void loop() {
  Serial.println(analogRead(A0));
  delay(50);
}
`,
      ),
    );
    await expect(page.locator('[data-part="led1"] wokwi-led')).toHaveJSProperty("value", true);
    await expect
      .poll(async () => (await printed(page)).length, { timeout: 15_000 })
      .toBeGreaterThan(3);
    for (const r of (await printed(page)).slice(-3))
      expect(Math.abs(r - 512)).toBeLessThanOrEqual(3);
    expect(errors).toEqual([]);
  });
  test("picking 22 kΩ for the lower divider resistor moves A0 from 512 to 704", async ({
    page,
  }) => {
    const errors = await runProject(
      page,
      "divider-22k",
      project(
        [
          part("bat", "battery-9v", 380, 40),
          part("u1", "regulator-7805", 460, 40),
          part("r1", "resistor", 540, 120, { resistance: 10000 }),
          part("r2", "resistor", 540, 180, { resistance: 10000 }),
        ],
        [
          ["bat:+", "u1:IN"],
          ["bat:-", "u1:GND"],
          ["u1:GND", "uno:GND.1"],
          ["u1:OUT", "r1:1"],
          ["r1:2", "r2:1"],
          ["r2:2", "uno:GND.2"],
          ["r1:2", "uno:A0"],
        ],
        `void setup() {
  Serial.begin(115200);
}

void loop() {
  Serial.println(analogRead(A0));
  delay(50);
}
`,
      ),
    );
    /** The last three readings are all within 3 counts of `target`. */
    const settled = (target: number) =>
      expect
        .poll(
          async () => {
            const r = (await printed(page)).slice(-3);
            return r.length === 3 && r.every((v) => Math.abs(v - target) <= 3);
          },
          { timeout: 15_000 },
        )
        .toBe(true);
    await settled(512);
    // While running: 5 V × 22 k / (10 k + 22 k) = 3.4375 V, and 3.4375 × 1024 / 5 = 704.
    await page.locator('[data-part="r2"]').click();
    await page.getByLabel("Resistance", { exact: true }).selectOption({ label: "22 kΩ" });
    await settled(704);
    expect(errors).toEqual([]);
  });
});
