/**
 * Other boards in the playground, against the real compiler (COMPILER_URL) and, for the ESP32,
 * the real esp32-sim service (ESP32_COMPILER_URL and ESP32_SIM_URL). Skipped when unset.
 */
import { expect, test, type Page } from "@playwright/test";
import { openPlayground, typeCode } from "./helpers";

test.setTimeout(240_000);
// One worker, in order: each RP2040 variant's first compile builds its core, and the sandboxed
// compiler has one CPU, so three cold builds at once outlast its 90 s RP2040 limit.
test.describe.configure({ mode: "default" });
const COMPILE = { timeout: 200_000 };

// Serial.begin comes first: on the Franzininho, ATTinyCore's Serial receives on PB1, the LED
// pin, and Serial.begin makes it an input again, as on the real board.
const blink = (pin: string) => `void setup() {
  Serial.begin(115200);
  pinMode(${pin}, OUTPUT);
}

void loop() {
  digitalWrite(${pin}, HIGH);
  Serial.println("on");
  delay(300);
  digitalWrite(${pin}, LOW);
  Serial.println("off");
  delay(300);
}
`;

/** Watches the board element's LED property and records every value it takes. */
async function ledValues(page: Page, tag: string, prop: string) {
  return page.locator(`[data-part="uno"] ${tag}`).evaluate((el, prop) => {
    const seen = new Set<boolean>();
    const read = () => seen.add(!!(el as unknown as Record<string, unknown>)[prop]);
    const t = setInterval(read, 20);
    return new Promise<boolean[]>((resolve) =>
      setTimeout(() => (clearInterval(t), resolve([...seen])), 2500),
    );
  }, prop);
}

async function runOn(page: Page, board: string, code: string) {
  await page.getByLabel("Example").selectOption("new");
  await page.getByLabel("Board", { exact: true }).selectOption(board);
  await typeCode(page, code);
  await page.getByRole("button", { name: "Run" }).click();
  await expect(page.getByTestId("run-state")).toHaveText("Running", COMPILE);
}

for (const [board, tag, prop, pin, serial] of [
  ["arduino-nano", "wokwi-arduino-nano", "led13", "13", true],
  ["arduino-mega", "wokwi-arduino-mega", "led13", "13", true],
  ["arduino-leonardo", "wokwi-arduino-uno", "led13", "13", true],
  ["pi-pico", "iotsprout-pi-pico", "led", "LED_BUILTIN", true],
  ["pi-pico-w", "iotsprout-pi-pico-w", "led", "LED_BUILTIN", true],
  ["nano-rp2040-connect", "wokwi-nano-rp2040-connect", "ledBuiltIn", "LED_BUILTIN", true],
  ["franzininho", "wokwi-franzininho", "led1", "PB1", false],
] as const)
  test(`${board}: Blink lights the on-board LED and Serial prints`, async ({ page }) => {
    test.skip(!process.env.COMPILER_URL, "needs COMPILER_URL (the compiler service)");
    const { errors } = await openPlayground(page);
    // ATTinyCore's Serial is a software UART at the rate the sketch asks for; the monitor
    // decodes 9600 baud, so the ATtiny sketch prints at 9600.
    await runOn(page, board, serial ? blink(pin) : blink(pin).replace("115200", "9600"));
    await expect(page.locator(`[data-part="uno"] ${tag}`)).toBeVisible();
    expect((await ledValues(page, tag, prop)).sort()).toEqual([false, true]);
    await expect(page.getByTestId("serial")).toContainText(/on\s*off/, { timeout: 10_000 });
    expect(errors).toEqual([]);
  });

test("ESP32 DevKit: Blink on GPIO2 runs in QEMU and lights the on-board LED", async ({ page }) => {
  test.skip(
    !process.env.ESP32_COMPILER_URL || !process.env.ESP32_SIM_URL,
    "needs ESP32_COMPILER_URL and ESP32_SIM_URL (the ESP32 compiler and esp32-sim)",
  );
  const { errors } = await openPlayground(page);
  await runOn(page, "esp32-devkit-v1", blink("2"));
  expect((await ledValues(page, "wokwi-esp32-devkit-v1", "led1")).sort()).toEqual([false, true]);
  await expect(page.getByTestId("serial")).toContainText(/on\s*off/, { timeout: 20_000 });
  expect(errors).toEqual([]);
});

test("ESP32 boards say they cannot run real-time robots; the Uno does not", async ({ page }) => {
  await openPlayground(page);
  const note = page.getByTestId("esp32-realtime-note");
  await expect(note).toHaveCount(0);
  test.skip(
    !process.env.ESP32_COMPILER_URL || !process.env.ESP32_SIM_URL,
    "the ESP32 is only selectable with ESP32_COMPILER_URL and ESP32_SIM_URL",
  );
  await page.getByLabel("Board", { exact: true }).selectOption("esp32-devkit-v1");
  await expect(note).toContainText("Uno, Nano, Mega or Pico");
});

test("the board list hides ESP32 boards when the service is off", async ({ page }) => {
  test.skip(!!process.env.ESP32_SIM_URL, "ESP32 is configured here");
  await openPlayground(page);
  const options = await page
    .getByLabel("Board", { exact: true })
    .locator("option")
    .allTextContents();
  expect(options).toContain("Arduino Leonardo");
  expect(options).not.toContain("ESP32 DevKit V1");
});
