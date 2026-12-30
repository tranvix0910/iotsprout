/**
 * Editing the circuit in its 3D view with a real mouse: wire two pins, move, turn and delete a
 * part, undo, and operate a button and a knob while a sketch runs. The 2D view shows the same project, so it says where things are and what changed.
 */
import { expect, test, type Page } from "@playwright/test";
import * as THREE from "three";
import { openPlayground, typeCode } from "./helpers";
import { cameraPosition, FOV, PX, toScreen } from "../src/features/canvas/view3d";

// Without a graphics card, as in CI, drawing the scene is slow.
test.describe.configure({ timeout: 120_000 });

type Rect = { x: number; y: number; w: number; h: number };

const view = (page: Page, v: "2d" | "3d") => page.getByTestId(`circuit-view-${v}`).click();
const hint = (page: Page) => page.getByTestId("circuit-3d-hint");

/** Parts and pins as the 2D view places them, in canvas pixels. */
const layout = (page: Page) =>
  page.evaluate(() => {
    const px = (el: Element, k: "left" | "top" | "width" | "height") =>
      parseFloat((el as HTMLElement).style[k]);
    const parts: Record<string, Rect> = {};
    for (const el of document.querySelectorAll("[data-part]"))
      parts[el.getAttribute("data-part")!] = {
        x: px(el, "left"),
        y: px(el, "top"),
        w: px(el, "width"),
        h: px(el, "height"),
      };
    const pins: Record<string, [number, number]> = {};
    for (const el of document.querySelectorAll("[data-pin]"))
      pins[el.getAttribute("data-pin")!] = [px(el, "left") + 4, px(el, "top") + 4];
    return { parts, pins };
  });

/** Switches to 3D and returns where a canvas point is on the page, at a height in metres. */
async function open3D(page: Page, parts: Record<string, Rect>) {
  await view(page, "3d");
  const canvas = page.getByTestId("circuit-3d").locator("canvas");
  await expect(canvas).toBeVisible({ timeout: 30_000 });
  await expect(hint(page)).toBeVisible({ timeout: 30_000 });
  await page.waitForLoadState("networkidle"); // the part models
  // Not the canvas's own box: it only gets its size after its first frame.
  const box = (await page.getByTestId("circuit-3d").boundingBox())!;
  const all = Object.values(parts);
  const [x0, z0] = [Math.min(...all.map((p) => p.x)), Math.min(...all.map((p) => p.y))];
  const x1 = Math.max(...all.map((p) => p.x + p.w));
  const z1 = Math.max(...all.map((p) => p.y + p.h));
  const b = {
    cx: ((x0 + x1) / 2) * PX,
    cz: ((z0 + z1) / 2) * PX,
    size: Math.max(x1 - x0, z1 - z0) * PX,
  };
  const camera = new THREE.PerspectiveCamera(FOV, box.width / box.height, 0.002, 20);
  camera.position.set(...cameraPosition(b, box.width / box.height));
  camera.lookAt(b.cx, 0, b.cz);
  camera.updateMatrixWorld();
  return ([x, z]: [number, number], height = 0): [number, number] => {
    const at = new THREE.Vector3(x * PX, height, z * PX);
    const [sx, sy] = toScreen(camera, box.width, box.height, at)!;
    return [box.x + sx, box.y + sy];
  };
}

/** Moves the mouse onto a pin (its height depends on the part) and checks that it is found. */
async function hoverPin(
  page: Page,
  at: (h: number) => [number, number],
  name: string,
): Promise<void> {
  await expect(async () => {
    for (let h = 0; h <= 0.012; h += 0.001) {
      await page.mouse.move(...at(h));
      await page.waitForTimeout(30);
      if ((await hint(page).textContent())?.startsWith(name)) return;
    }
    throw new Error(`${name} not found`);
  }).toPass({ timeout: 40_000 });
}

/** Moves the mouse onto a part, once the scene is up and says it can be moved. */
async function hoverPart(page: Page, [x, y]: [number, number], cursor = "move") {
  await expect(async () => {
    await page.mouse.move(x + 1, y);
    await page.mouse.move(x, y);
    await expect(page.getByTestId("circuit-3d")).toHaveCSS("cursor", cursor, { timeout: 1000 });
  }).toPass({ timeout: 40_000 });
}

test("wires, moves, turns and deletes parts in the 3D view", async ({ page }) => {
  await page.goto("/courses/arduino-basics/01-blink");
  await expect(page.locator('[data-part="uno"]')).toBeVisible();
  await expect(page.locator("[data-wire]")).toHaveCount(0);
  const { parts, pins } = await layout(page);
  const ids = Object.keys(parts);
  const resistor = ids.find((id) => id.startsWith("r"))!;
  const led = ids.find((id) => id.startsWith("led"))!;

  // Wire pin 13 to the resistor, and drop a second wire half way with Escape.
  let at = await open3D(page, parts);
  await hoverPin(page, (h) => at(pins["uno:13"]!, h), "uno 13");
  await page.mouse.down();
  await page.mouse.up();
  await expect(hint(page)).toContainText("Click another pin to finish the wire");
  await hoverPin(page, (h) => at(pins[`${resistor}:1`]!, h), `${resistor} 1`);
  await page.mouse.down();
  await page.mouse.up();
  await expect(hint(page)).toContainText("Drag a part to move it");
  await hoverPin(page, (h) => at(pins[`${led}:A`]!, h), `${led} A`);
  await page.mouse.down();
  await page.mouse.up();
  await page.keyboard.press("Escape");
  await expect(hint(page)).toContainText("Drag a part to move it");
  await hoverPin(page, (h) => at(pins[`${led}:A`]!, h), `${led} A`);
  await page.mouse.down();
  await page.mouse.up();
  await expect(hint(page)).toContainText("Click another pin");
  await page.mouse.click(...at([parts[led]!.x + 100, parts[led]!.y])); // the empty desk
  await expect(hint(page)).toContainText("Drag a part to move it");
  await view(page, "2d");
  await expect(page.locator("[data-wire]")).toHaveCount(1);
  await expect(
    page.getByRole("button", { name: `Wire from uno 13 to ${resistor} 1` }),
  ).toBeAttached();

  // Drag the LED by its body, 4 mm above the desk; one undo step puts it back.
  at = await open3D(page, parts);
  const middle: [number, number] = [
    parts[led]!.x + parts[led]!.w / 2,
    parts[led]!.y + parts[led]!.h / 2,
  ];
  await hoverPart(page, at(middle, 0.004));
  await page.mouse.down();
  await page.mouse.move(...at([middle[0] - 30, middle[1] + 30], 0.004), { steps: 5 });
  await page.mouse.move(...at([middle[0] - 60, middle[1] + 60], 0.004), { steps: 5 });
  await page.mouse.up();
  await page.keyboard.press("r");
  await view(page, "2d");
  const moved = (await layout(page)).parts[led]!;
  expect(Math.abs(moved.x - (parts[led]!.x - 60))).toBeLessThanOrEqual(20);
  expect(Math.abs(moved.y - (parts[led]!.y + 60))).toBeLessThanOrEqual(20);
  await expect(page.locator(`[data-part="${led}"]`)).toHaveCSS("transform", /matrix\(0, 1/);
  await view(page, "3d");
  await expect(hint(page)).toBeVisible();
  await page.keyboard.press("ControlOrMeta+z");
  await page.keyboard.press("ControlOrMeta+z");
  await view(page, "2d");
  expect((await layout(page)).parts[led]).toEqual(parts[led]);

  // Delete works on what was clicked; a click on the empty desk selects nothing.
  at = await open3D(page, parts);
  await hoverPart(page, at(middle, 0.004));
  await page.mouse.down();
  await page.mouse.up();
  await page.keyboard.press("Delete");
  await view(page, "2d");
  await expect(page.locator(`[data-part="${led}"]`)).toHaveCount(0);
  await expect(page.locator('[data-part="uno"]')).toHaveCount(1);
});

test("dragging the desk turns the view and leaves the circuit alone", async ({ page }) => {
  await page.goto("/courses/arduino-basics/01-blink");
  await expect(page.locator('[data-part="uno"]')).toBeVisible();
  const before = await layout(page);
  await open3D(page, before.parts);
  const canvas = page.getByTestId("circuit-3d").locator("canvas");
  const box = (await canvas.boundingBox())!;
  const still = await canvas.screenshot();
  await page.mouse.move(box.x + 60, box.y + box.height - 90);
  await page.mouse.down();
  await page.mouse.move(box.x + 260, box.y + box.height - 140, { steps: 8 });
  await page.mouse.up();
  await expect
    .poll(async () => (await canvas.screenshot()).equals(still), { timeout: 30_000 })
    .toBe(false);
  await view(page, "2d");
  expect(await layout(page)).toEqual(before);
});

// Running compiles the sketch, so this needs the compiler (COMPILER_URL).
test("while a sketch runs, a button is pressed and a knob is turned in 3D", async ({ page }) => {
  test.skip(!process.env.COMPILER_URL, "needs COMPILER_URL (the compiler service)");
  await openPlayground(page);
  const run = async () => {
    await page.getByRole("button", { name: "Run" }).click();
    await expect(page.getByTestId("run-state")).toHaveText("Running", { timeout: 60_000 });
  };
  const middle = (r: Rect): [number, number] => [r.x + r.w / 2, r.y + r.h / 2];
  const serial = page.getByTestId("serial");

  await page.getByLabel("Example").selectOption("button");
  await expect(page.locator('[data-part="btn1"]')).toBeVisible();
  await typeCode(
    page,
    `void setup() { pinMode(2, INPUT_PULLUP); Serial.begin(9600); }
bool was = true;
void loop() {
  bool up = digitalRead(2);
  if (up != was) Serial.println(up ? "released" : "pressed");
  was = up;
}`,
  );
  let { parts } = await layout(page);
  await run();
  let at = await open3D(page, parts);
  await expect(hint(page)).toContainText("Press a button");
  await hoverPart(page, at(middle(parts.btn1!), 0.005), "pointer");
  await page.mouse.down();
  await expect(serial).toHaveText(/^\s*pressed\s*$/);
  await page.mouse.up();
  await expect(serial).toHaveText(/^\s*pressed\s*released\s*$/);
  await page.getByRole("button", { name: "Stop" }).click();
  await expect(hint(page)).toContainText("Drag a part to move it");
  await view(page, "2d");
  expect((await layout(page)).parts).toEqual(parts); // operated, not moved

  page.once("dialog", (d) => d.accept()); // replaces the edited sketch
  await page.getByLabel("Example").selectOption("potentiometer");
  await expect(page.locator('[data-part="pot1"]')).toBeVisible();
  ({ parts } = await layout(page));
  await run();
  at = await open3D(page, parts);
  const [x, y] = at(middle(parts.pot1!), 0.004);
  await hoverPart(page, [x, y], "pointer");
  await page.mouse.down();
  await page.mouse.move(x + 50, y, { steps: 3 });
  await page.mouse.up();
  await expect(hint(page)).toContainText("pot1 768");
  await expect(serial).toContainText("768");
  await view(page, "2d");
  expect((await layout(page)).parts).toEqual(parts);
});
