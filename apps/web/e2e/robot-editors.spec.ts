/**
 * The Robot Builder and World Editor (T15.8, T15.9): build a 2WD car from scratch in 3D, draw
 * a custom world, export the project, import it again and run the car in that world. The run
 * needs COMPILER_URL (the compiler service), like the other Run tests.
 */
import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

async function newRobot(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto("/playground");
  await expect(page.locator('[data-part="uno"] wokwi-arduino-uno')).toBeVisible();
  await page.locator("#example").selectOption("new-robot");
  await expect(page.locator('[data-part="l298n1"]')).toBeVisible();
  await page.getByRole("tab", { name: "Robot" }).click();
  await expect(page.getByTestId("builder-scene")).toBeVisible();
  return errors;
}

/** Arms a catalog part and attaches it to a snap point (or places it free). */
async function addPart(page: Page, mech: string, onto = "free") {
  await page.getByLabel("Find a part").fill(mech);
  await page.locator(`[data-mech="${mech}"]`).click();
  await page.getByTestId("attach").locator(`[data-snap="${onto}"]`).click();
  await expect(page.getByTestId("attach")).toHaveCount(0);
}

const stat = (page: Page, id: string) =>
  page.getByTestId("robot-stats").locator(`[data-stat="${id}"]`);

test.describe("robot builder and world editor", () => {
  test.setTimeout(240_000);

  test("builds a 2WD car from scratch, draws a world, saves, reloads and runs it", async ({
    page,
  }) => {
    const errors = await newRobot(page);
    await expect(stat(page, "parts")).toHaveText("0");
    // Parts attach at snap points: the same list keyboard users use instead of the 3D view.
    await addPart(page, "chassis-2wd");
    await expect(stat(page, "parts")).toHaveText("1");
    await addPart(page, "motor-tt", "plate1:motor-left");
    await addPart(page, "motor-tt", "plate1:motor-right");
    await addPart(page, "wheel-65", "motor1:shaft-left");
    await addPart(page, "wheel-65", "motor2:shaft-right");
    await addPart(page, "caster-ball", "plate1:caster");
    await addPart(page, "battery-aa-4", "plate1:top");
    await expect(stat(page, "parts")).toHaveText("7");
    await expect(page.locator("[data-joint]")).toHaveCount(2);
    // Plate, two TT motors and wheels, a caster and 4 × AA: about a third of a kilogram.
    await expect(stat(page, "mass")).toHaveText(/^3\d\d g$/);
    await expect(stat(page, "minutes")).toContainText("min");

    // Link each motor to its L298N channel.
    for (const [motor, channel] of [
      ["motor1", "A"],
      ["motor2", "B"],
    ] as const) {
      await page.locator(`[data-robot-part="${motor}"]`).click();
      await expect(page.getByTestId("part-inspector")).toHaveAttribute("data-selected", motor);
      await page.getByTestId("link-motor").selectOption(`l298n1:${channel}`);
    }
    await expect(page.locator('[data-joint="axle1"]')).toContainText("input l298n1:A");
    await expect(page.locator('[data-joint="axle2"]')).toContainText("input l298n1:B");

    // World: a goal zone 60 cm ahead of the start and a wall behind it.
    await page.getByRole("tab", { name: "World" }).click();
    const floor = page.getByTestId("world-canvas");
    await expect(floor).toBeVisible();
    const at = async (x: number, z: number) => {
      const b = (await floor.boundingBox())!;
      const k = Math.min(b.width / 4, b.height / 4) * 0.95;
      await floor.click({ position: { x: b.width / 2 + x * k, y: b.height / 2 + z * k } });
    };
    await page.getByText("Goal zone", { exact: true }).click();
    await at(0.6, 0);
    await page.getByText("Wall", { exact: true }).click();
    await at(1.4, -0.8);
    await at(1.4, 0.8);
    await page.getByText("Line", { exact: true }).click();
    await at(0, 0);
    await at(0.6, 0.3);
    await at(1.2, 0);
    await page.getByRole("button", { name: /Finish line/ }).click();
    await expect(page.getByTestId("world-counts")).toContainText("1 lines · 1 walls");
    await expect(page.getByTestId("world-counts")).toContainText("1 goals");

    // Save: export the project file, then load it into a fresh page.
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export" }).click();
    const saved = JSON.parse(await readFile((await (await download).path())!, "utf8"));
    expect(saved.robot.joints).toHaveLength(2);
    expect(saved.world.goals[0].id).toBe("goal1");
    expect(saved.world.floor.lines[0].smooth).toBe(true);

    await page.goto("/playground");
    await expect(page.locator('[data-part="uno"] wokwi-arduino-uno')).toBeVisible();
    await page.getByTestId("import-file").setInputFiles({
      name: "built-car.sprout.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(saved)),
    });
    await expect(page.locator("#project-name")).toHaveValue("built car");
    await page.getByRole("tab", { name: "Robot" }).click();
    await expect(stat(page, "parts")).toHaveText("7");
    await page.getByRole("tab", { name: "World" }).click();
    await expect(page.getByTestId("world-counts")).toContainText("1 goals");

    test.skip(!process.env.COMPILER_URL, "running the car needs COMPILER_URL");
    await page.getByRole("tab", { name: "Sandbox" }).click();
    await page.getByText("Top-down 2D", { exact: true }).click();
    await page.getByRole("button", { name: "Run" }).click();
    await expect(page.getByTestId("run-state")).toHaveText("Running", { timeout: 90_000 });
    await expect(page.getByTestId("telemetry")).toBeVisible({ timeout: 30_000 });
    // The starter sketch drives both wheels forward: the car crosses the goal zone at 0.6 m
    // and is stopped by the custom wall at 1.4 m (it never gets through).
    const x = async () => parseFloat(await page.locator('[data-telemetry="x"]').innerText());
    await expect.poll(x, { timeout: 45_000 }).toBeGreaterThan(0.6);
    await expect.poll(x, { timeout: 45_000 }).toBeGreaterThan(1.2);
    // Simulated time, not wall-clock time: a slow runner must still give the car 2 s at the wall.
    const step = async () => Number(await page.getByTestId("telemetry").getAttribute("data-step"));
    const nearWall = await step();
    await expect.poll(step, { timeout: 90_000 }).toBeGreaterThan(nearWall + 2000);
    expect(await x()).toBeLessThan(1.4);
    expect(errors).toEqual([]);
  });

  test("the spec panel warns when thrust-to-weight is below 2", async ({ page }) => {
    // 22 parts, and each click re-renders the 3D builder: about 5 s a click on CI's software WebGL.
    test.setTimeout(480_000);
    await newRobot(page);
    await addPart(page, "frame-quad-x-250");
    for (let i = 0; i < 4; i++) await addPart(page, "motor-2205");
    for (let i = 1; i <= 4; i++) await addPart(page, "prop-5045", `motor${i}:prop`);
    await addPart(page, "battery-lipo-4s-1500");
    await expect(stat(page, "twr")).toBeVisible();
    await expect(page.getByTestId("twr-warning")).toHaveCount(0);
    for (let i = 0; i < 12; i++) await addPart(page, "battery-lipo-4s-1500");
    await expect(page.getByTestId("twr-warning")).toBeVisible();
    await expect(stat(page, "minutes")).toContainText("min");
  });

  test("the world picker loads a sample world", async ({ page }) => {
    await newRobot(page);
    await page.getByRole("tab", { name: "World" }).click();
    page.once("dialog", (d) => void d.accept());
    await page.getByTestId("sample-world").selectOption("line-track");
    await expect(page.getByTestId("world-counts")).toContainText("1 lines");
  });
});
