import { expect, test } from "@playwright/test";
import { box, center, openPlayground, partPos, scale } from "./helpers";

test("wheel zooms around the cursor and the grid scales with it", async ({ page }) => {
  const { canvas, errors } = await openPlayground(page);
  const board = page.locator('[data-part="uno"]');
  const before = await box(board);
  // Put the cursor on the board's top-left corner; that point must stay put while zooming.
  const anchor = { x: before.x + 30, y: before.y + 30 };
  await page.mouse.move(anchor.x, anchor.y);
  const grid = await canvas.evaluate((el) => getComputedStyle(el).backgroundSize);
  await page.mouse.wheel(0, -400);
  await expect.poll(() => scale(canvas)).toBeGreaterThan(1.5);
  const s = await scale(canvas);
  const after = await box(board);
  expect(after.width / before.width).toBeCloseTo(s, 1);
  expect(after.x + 30 * s).toBeCloseTo(anchor.x, 0);
  expect(after.y + 30 * s).toBeCloseTo(anchor.y, 0);
  expect(await canvas.evaluate((el) => getComputedStyle(el).backgroundSize)).not.toBe(grid);
  await page.mouse.wheel(0, 2000);
  await expect.poll(() => scale(canvas)).toBe(0.25);
  expect(errors).toEqual([]);
});

test("dragging the empty grid pans the view", async ({ page }) => {
  const { canvas } = await openPlayground(page);
  const c = await box(canvas);
  const board = page.locator('[data-part="uno"]');
  const before = await box(board);
  const bg = await canvas.evaluate((el) => getComputedStyle(el).backgroundPosition);
  await page.mouse.move(c.x + c.width - 40, c.y + 40);
  await page.mouse.down();
  await page.mouse.move(c.x + c.width - 140, c.y + 100, { steps: 5 });
  await page.mouse.up();
  const after = await box(board);
  expect(after.x - before.x).toBeCloseTo(-100, 0);
  expect(after.y - before.y).toBeCloseTo(60, 0);
  expect(await canvas.evaluate((el) => getComputedStyle(el).backgroundPosition)).not.toBe(bg);
  await page.getByRole("button", { name: "Reset view" }).click();
  expect((await box(board)).x).toBeCloseTo(before.x, 0);
});

test("parts are dragged from the palette, moved, rotated and deleted, with undo/redo", async ({
  page,
}) => {
  const { canvas, errors } = await openPlayground(page);
  const c = await box(canvas);
  await page.locator('[data-palette="led"]').dragTo(canvas, {
    targetPosition: { x: c.width - 120, y: 120 },
  });
  const led = page.locator('[data-part="led2"]');
  await expect(led.locator("wokwi-led")).toBeVisible();
  const [x0, y0] = await partPos(page, "led2");
  expect(x0 % 10).toBe(0); // snapped to the grid
  expect(y0 % 10).toBe(0);

  const from = await center(led);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 47, from.y + 31, { steps: 6 });
  await page.mouse.up();
  const [x1, y1] = await partPos(page, "led2");
  expect([x1 - x0, y1 - y0]).toEqual([50, 30]);

  await page.keyboard.press("r");
  await expect(led).toHaveCSS("transform", /matrix/);
  await page.keyboard.press("ControlOrMeta+z"); // undo rotate
  await expect(led).toHaveCSS("transform", "none");
  await page.keyboard.press("ControlOrMeta+z"); // undo move (one step for the whole drag)
  expect(await partPos(page, "led2")).toEqual([x0, y0]);
  await page.keyboard.press("ControlOrMeta+Shift+z"); // redo move
  expect(await partPos(page, "led2")).toEqual([x1, y1]);

  await led.click();
  await page.keyboard.press("Delete");
  await expect(led).toHaveCount(0);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(led).toHaveCount(1);
  await page.keyboard.press("ControlOrMeta+z"); // redo-able history back to before the drop
  await page.keyboard.press("ControlOrMeta+z");
  await expect(led).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("clicking pin to pin makes a bent wire that can be recolored and deleted", async ({
  page,
}) => {
  const { canvas } = await openPlayground(page);
  await page.locator('[data-palette="led"]').click(); // adds led2
  const wires = page.locator("[data-wire]");
  const count = await wires.count();
  await page.locator('[data-pin="uno:7"]').click();
  const c = await box(canvas);
  await page.mouse.move(c.x + c.width - 80, c.y + c.height - 80);
  await expect(page.getByTestId("wire-preview")).toBeVisible();
  await page.mouse.click(c.x + c.width - 60, c.y + c.height - 60); // bend point on the grid
  await page.locator('[data-pin="led2:A"]').click();
  await expect(wires).toHaveCount(count + 1);
  const wire = wires.last().locator("path").nth(1);
  const d = (await wire.getAttribute("d"))!;
  // Only horizontal or vertical segments: at least one corner beyond the bend point.
  expect(d.split("L").length).toBeGreaterThanOrEqual(4);

  // The new wire is selected; recolor it in the properties panel.
  const color = page.getByLabel("Color");
  await color.selectOption("red");
  await expect(wire).toHaveAttribute("stroke", "#ef4444");
  // The circuit model sees the new wire: the LED is wired but has no ground yet.
  await expect(page.getByTestId("warnings")).toContainText("led2 is not connected to GND");

  await page.getByRole("button", { name: "Delete wire" }).click();
  await expect(wires).toHaveCount(count);
  await expect(page.getByText("No problems found.")).toBeVisible();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(wires).toHaveCount(count + 1);
});

test("clicking an existing wire selects it and Delete removes it", async ({ page }) => {
  await openPlayground(page);
  const wires = page.locator("[data-wire]");
  const count = await wires.count();
  const hit = wires.first().locator("path[role=button]");
  // A real mouse click on the stroke, not a dispatched event, so hit testing is exercised.
  const at = await hit.evaluate((p: SVGPathElement) => {
    const q = p.getPointAtLength(p.getTotalLength() / 4);
    const m = p.getScreenCTM()!;
    return { x: q.x * m.a + m.e, y: q.y * m.d + m.f };
  });
  await page.mouse.click(at.x, at.y);
  await expect(hit).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Delete wire" })).toBeVisible();
  await page.keyboard.press("Delete");
  await expect(wires).toHaveCount(count - 1);
});

test("dragging a wire slides its segment and keeps both ends on their pins", async ({ page }) => {
  await openPlayground(page);
  const hit = page.locator("[data-wire]").nth(1).locator("path[role=button]");
  const before = (await hit.getAttribute("d"))!;
  const at = await hit.evaluate((p: SVGPathElement) => {
    const q = p.getPointAtLength(p.getTotalLength() / 2);
    const m = p.getScreenCTM()!;
    return { x: q.x * m.a + m.e, y: q.y * m.d + m.f };
  });
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x + 40, at.y + 40, { steps: 6 });
  await page.mouse.up();
  await expect(hit).not.toHaveAttribute("d", before);
  const corners = (d: string) =>
    d
      .split(/[ML]/)
      .filter(Boolean)
      .map((s) => s.trim());
  const after = corners((await hit.getAttribute("d"))!);
  expect(after[0]).toBe(corners(before)[0]);
  expect(after.at(-1)).toBe(corners(before).at(-1));
  // Still only horizontal and vertical segments.
  const pts = after.map((s) => s.split(" ").map(Number));
  for (let i = 1; i < pts.length; i++)
    expect(pts[i]![0] === pts[i - 1]![0] || pts[i]![1] === pts[i - 1]![1]).toBe(true);
  // One drag is one undo step.
  await page.keyboard.press("ControlOrMeta+z");
  await expect(hit).toHaveAttribute("d", before);
});

test("the properties panel edits resistor value and LED color", async ({ page }) => {
  await openPlayground(page);
  await page.locator('[data-part="r1"]').click();
  await page.getByLabel("Resistance", { exact: true }).selectOption("1000");
  await expect(page.locator('[data-part="r1"] wokwi-resistor')).toHaveJSProperty("value", "1000");
  await page.locator('[data-part="led1"]').click();
  await page.getByLabel("Color").selectOption("blue");
  await expect(page.locator('[data-part="led1"] wokwi-led')).toHaveJSProperty("color", "blue");
  // Saved in the project: undo brings the old value back.
  await page.keyboard.press("ControlOrMeta+z");
  await expect(page.locator('[data-part="led1"] wokwi-led')).toHaveJSProperty("color", "red");
});

test("parts can be selected and moved with the keyboard", async ({ page }) => {
  await openPlayground(page);
  await page.getByTestId("canvas").focus();
  await page.keyboard.press("Tab"); // first part: the board
  await page.keyboard.press("Tab");
  await expect(page.locator('[data-part="r1"]')).toBeFocused();
  await expect(page.getByRole("heading", { name: /Resistor r1/ })).toBeVisible();
  const [x, y] = await partPos(page, "r1");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Shift+ArrowDown");
  expect(await partPos(page, "r1")).toEqual([x + 10, y + 50]);
  await page.keyboard.press("r");
  await expect(page.locator('[data-part="r1"]')).toHaveCSS("transform", /matrix/);
  await page.keyboard.press("+");
  await expect(page.getByTestId("zoom")).toHaveText("125%");
});

// Running an example compiles its sketch, so these need the compiler (COMPILER_URL).
test.describe("with the compiler", () => {
  test.skip(!process.env.COMPILER_URL, "needs COMPILER_URL (the compiler service)");
  test.setTimeout(90_000);

  test("running Blink blinks the LED; warnings show next to the canvas", async ({ page }) => {
    const { errors } = await openPlayground(page);
    await page.getByRole("button", { name: "Run" }).click();
    await expect(page.getByTestId("run-state")).toHaveText("Running", { timeout: 60_000 });
    const led = page.locator('[data-part="led1"] wokwi-led');
    await expect(led).toHaveJSProperty("value", true, { timeout: 3000 });
    await expect(led).toHaveJSProperty("value", false, { timeout: 3000 });
    await expect(page.getByText("No problems found.")).toBeVisible();

    // Remove the resistor while running: the LED now sits straight on output pin 13.
    await page.locator('[data-part="r1"]').click();
    await page.keyboard.press("Delete");
    await page.locator('[data-pin="uno:13"]').click();
    await page.locator('[data-pin="led1:A"]').click();
    await expect(page.getByTestId("warnings")).toContainText("has no resistor");
    await expect(led).toHaveJSProperty("value", true, { timeout: 3000 });
    await page.getByRole("button", { name: "Stop" }).click();
    await expect(led).toHaveJSProperty("value", false); // the drawing resets when the run stops
    expect(errors).toEqual([]);
  });

  test("pressing the canvas button drives the button sketch", async ({ page }) => {
    await openPlayground(page);
    await page.getByLabel("Example").selectOption("button");
    await page.getByRole("button", { name: "Run" }).click();
    await expect(page.getByTestId("run-state")).toHaveText("Running", { timeout: 60_000 });
    const led = page.locator('[data-part="led1"] wokwi-led');
    await expect(led).toHaveJSProperty("value", false);
    const btn = await center(page.locator('[data-part="btn1"]'));
    await page.mouse.move(btn.x, btn.y);
    await page.mouse.down();
    await expect(led).toHaveJSProperty("value", true);
    await page.mouse.up();
    await expect(led).toHaveJSProperty("value", false);
  });

  test("the servo turns and the buzzer sounds while running", async ({ page }) => {
    await openPlayground(page);
    await page.getByLabel("Example").selectOption("servo");
    await page.getByRole("button", { name: "Run" }).click();
    await expect(page.getByTestId("run-state")).toHaveText("Running", { timeout: 60_000 });
    await expect
      .poll(() =>
        page
          .locator('[data-part="servo1"] wokwi-servo')
          .evaluate((el) => (el as unknown as { angle: number }).angle),
      )
      .toBeGreaterThan(85);
    await page.getByRole("button", { name: "Stop" }).click();
    await page.getByLabel("Example").selectOption("melody");
    await page.getByRole("button", { name: "Run" }).click();
    await expect(page.getByTestId("run-state")).toHaveText("Running", { timeout: 60_000 });
    const buzzer = page.locator('[data-part="bz1"] wokwi-buzzer');
    await expect(buzzer).toHaveJSProperty("hasSignal", true);
    await page.getByRole("button", { name: "Stop" }).click();
    await expect(buzzer).toHaveJSProperty("hasSignal", false);
  });

  test("the potentiometer feeds analogRead", async ({ page }) => {
    await openPlayground(page);
    await page.getByLabel("Example").selectOption("potentiometer");
    await page.getByRole("button", { name: "Run" }).click();
    await expect(page.getByTestId("run-state")).toHaveText("Running", { timeout: 60_000 });
    const last = async () =>
      Number((await page.getByTestId("serial").innerText()).trim().split("\n").at(-1));
    await expect.poll(last).toBeGreaterThan(500);
    await page.locator('[data-part="pot1"]').click({ position: { x: 5, y: 5 } }); // select without turning
    await page.getByLabel(/Position/).fill("100");
    await expect.poll(last).toBeLessThan(120);
  });
});

test("the parts list exposes only its options to keyboard and screen readers", async ({ page }) => {
  await openPlayground(page);
  const list = page.getByRole("listbox", { name: "Parts" });
  await expect(list.getByRole("group", { name: "Input" })).toBeVisible();
  // Part previews are web components with controls of their own; none may take focus.
  const previews = list.locator('[role="option"] > [aria-hidden="true"]');
  expect(await previews.count()).toBeGreaterThan(10);
  const notInert = await previews.evaluateAll(
    (els) => els.filter((e) => !(e as HTMLElement).inert).length,
  );
  expect(notInert).toBe(0);
  // The playground's controls sit inside the main landmark.
  await expect(page.getByRole("main").getByLabel("Board", { exact: true })).toBeVisible();
});

test("a new wire is routed around parts, without diagonals, and drawn above them", async ({
  page,
}) => {
  await openPlayground(page);
  await page.locator('[data-palette="led"]').click(); // adds led2
  await page.locator('[data-pin="uno:7"]').click();
  await page.locator('[data-pin="led2:A"]').click();
  const hit = page.locator("[data-wire]").last().locator("path[role=button]");
  const pts = (await hit.getAttribute("d"))!
    .split(/[ML]/)
    .filter(Boolean)
    .map((s) => s.trim().split(" ").map(Number));
  for (let i = 1; i < pts.length; i++)
    expect(pts[i]![0] === pts[i - 1]![0] || pts[i]![1] === pts[i - 1]![1]).toBe(true);
  // The wire layer paints after the parts, so a wire that crosses a part stays visible.
  const onTop = await page.evaluate(() => {
    const svg = document.querySelector("[data-wire]")!.closest("svg")!;
    const part = document.querySelector("[data-part]")!;
    return (
      !!(part.compareDocumentPosition(svg) & Node.DOCUMENT_POSITION_FOLLOWING) &&
      getComputedStyle(svg).zIndex !== "-10"
    );
  });
  expect(onTop).toBe(true);
});
