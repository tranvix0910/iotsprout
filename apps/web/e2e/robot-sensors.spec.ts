/**
 * Robot sensor modules (Phase 15) in the run loop: each starter example runs its module in the
 * browser, and the properties panel changes what it senses. Needs COMPILER_URL.
 */
import { expect, test, type Page } from "@playwright/test";
import { openPlayground } from "./helpers";

async function run(page: Page, example: string) {
  const { errors } = await openPlayground(page);
  await page.getByLabel("Example").selectOption(example);
  await page.getByRole("button", { name: "Run" }).click();
  await expect(page.getByTestId("run-state")).toHaveText("Running", { timeout: 90_000 });
  return { errors, serial: page.getByTestId("serial") };
}

test.describe("robot sensors in the run loop", () => {
  test.skip(!process.env.COMPILER_URL, "needs COMPILER_URL (the compiler service)");
  test.setTimeout(120_000);

  test("the VL53L0X prints the distance set with its slider", async ({ page }) => {
    const { errors, serial } = await run(page, "vl53l0x");
    // The log's text runs lines together: "ok500500…".
    await expect(serial).toContainText("ok500500", { timeout: 15_000 });
    await page.locator('[data-part="tof1"]').focus();
    await page.getByRole("slider", { name: /^Distance/ }).fill("1234");
    await expect(serial).toContainText("12341234", { timeout: 10_000 });
    expect(errors).toEqual([]);
  });

  test("the VL53L1X ranges continuously in long mode", async ({ page }) => {
    const { errors, serial } = await run(page, "vl53l1x");
    await expect(serial).toContainText("1500 range valid", { timeout: 15_000 });
    expect(errors).toEqual([]);
  });

  for (const id of ["qmc5883l", "hmc5883l"])
    test(`the ${id} heading follows the module's heading`, async ({ page }) => {
      const { errors, serial } = await run(page, id);
      await expect(serial).toContainText(/ (29\.\d|30\.\d)-?\d/, { timeout: 15_000 });
      await page.locator('[data-part="mag1"]').focus();
      await page.getByRole("slider", { name: /^Heading/ }).fill("120");
      await expect(serial).toContainText(/ (119\.\d|120\.\d)-?\d/, { timeout: 10_000 });
      expect(errors).toEqual([]);
    });

  test("the MS5837 reports the depth", async ({ page }) => {
    const { errors, serial } = await run(page, "ms5837");
    await expect(serial).toContainText(/ 20\.00 1\.(4\d|5\d)/, { timeout: 15_000 });
    expect(errors).toEqual([]);
  });

  test("the INA219 reports the battery voltage and current", async ({ page }) => {
    const { errors, serial } = await run(page, "ina219");
    await expect(serial).toContainText(/7\.4\d\d [\d.]+ 35\d\.\d/, { timeout: 15_000 });
    expect(errors).toEqual([]);
  });

  test("the TCS34725 names the colour and its swatch follows the sliders", async ({ page }) => {
    const { errors, serial } = await run(page, "tcs34725");
    await expect(serial).toContainText(" red", { timeout: 15_000 });
    await page.locator('[data-part="rgb1"]').focus();
    await page.getByRole("slider", { name: /^Red/ }).fill("20");
    await page.getByRole("slider", { name: /^Blue/ }).fill("230");
    await expect(serial).toContainText(" blue", { timeout: 10_000 });
    const swatch = page.locator('[data-part="rgb1"] [data-fill="swatch"]');
    await expect(swatch).toHaveAttribute("fill", "rgb(20, 30, 230)", { timeout: 5000 });
    expect(errors).toEqual([]);
  });

  test("robot inputs: the obstacle LED, bumper and QTR line react", async ({ page }) => {
    const { errors, serial } = await run(page, "robot-inputs");
    await expect(serial).toContainText("clear open 0", { timeout: 15_000 });
    await page.locator('[data-part="ir1"]').focus();
    await page.getByRole("slider", { name: /^Object distance/ }).fill("5");
    await page.locator('[data-part="bump1"]').focus();
    await page.getByLabel("Pressed").check();
    await expect(serial).toContainText("obstacle pressed", { timeout: 10_000 });
    const led = page.locator('[data-part="ir1"] [data-show="ledSignal"]');
    await expect(led).toBeVisible();
    // The QTR's sensors 4 and 5 sit over the line: drawn lit.
    await expect(page.locator('[data-part="qtr1"] [data-show="dark3"]')).toBeVisible();
    await expect(page.locator('[data-part="qtr1"] [data-show="dark0"]')).toBeHidden();
    expect(errors).toEqual([]);
  });

  test("the RC receiver's PPM channels follow the sliders", async ({ page }) => {
    const { errors, serial } = await run(page, "rc-ppm");
    await expect(serial).toContainText(/1(19\d|20\d) 1(79\d|80\d) /, { timeout: 15_000 });
    await page.locator('[data-part="rx1"]').focus();
    await page.getByRole("slider", { name: /^Channel 3/ }).fill("1700");
    await expect(serial).toContainText(/ 1(69\d|70\d) 1[0-9]{3}/, { timeout: 10_000 });
    expect(errors).toEqual([]);
  });

  test("the lidar scan reaches the Mega's Serial1", async ({ page }) => {
    const { errors, serial } = await run(page, "rplidar");
    await expect(serial).toContainText("health 0", { timeout: 15_000 });
    await expect(serial).toContainText(/(199\d|200\d) (149\d|150\d) /, { timeout: 15_000 });
    expect(errors).toEqual([]);
  });
});
