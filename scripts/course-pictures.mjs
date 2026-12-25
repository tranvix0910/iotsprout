/**
 * Takes the course card pictures (apps/web/public/pictures) from the running app: a robot course
 * shows its robot in the 3D sandbox, a circuit course its circuit and a theory course a diagram.
 *
 *   node scripts/course-pictures.mjs http://127.0.0.1:3000 [course ...]
 *
 * Needs the web app with a compiler, Playwright's Chromium and `cwebp`.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const { chromium } = createRequire(join(root, "apps/web/package.json"))("@playwright/test");
const content = join(root, "content/courses");
const out = join(root, "apps/web/public/pictures/courses");

// The lesson that shows a course best; the first lesson otherwise.
const LESSON = {
  "arduino-basics": "10-traffic-light",
  competitions: "02-sumo-find-and-push",
  "drone-basics": "02-mixing",
  "iot-with-mqtt": "05-smart-garden",
  "underwater-robots": "02-robot-fish",
  "legged-robots": "03-robot-dog-trot",
  "machines-plotter-cnc-printer": "02-xy-plotter",
  "outdoor-autonomous-vehicles": "02-rocker-bogie",
  "robot-arms": "02-pick-and-place",
  "robotics-fundamentals": "11-pid-and-tuning",
  "self-driving-basics": "06-scan-and-avoid",
};

// Robots that look better from the orbit camera than from behind, with its keys: J/L turn, I/K
// tilt, U/O zoom (features/robot/cameraKeys.ts).
const ORBIT = {
  "drone-basics": "jjjji",
  "drones-first-flights": "jjjjiooooo",
  "legged-robots": "jjjjuuuu",
  "multirotor-flight-control": "llllllllkk",
};

const [base = "http://127.0.0.1:3000", ...only] = process.argv.slice(2);
const slugs = readdirSync(content).filter((d) => existsSync(join(content, d, "course.json")));
const queue = only.length ? only : slugs;
const tmp = mkdtempSync(join(tmpdir(), "course-pictures-"));
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ["--use-angle=default", "--enable-gpu"] });

async function picture(slug) {
  const lesson = LESSON[slug] ?? readdirSync(join(content, slug)).sort()[0];
  const file = join(content, slug, lesson, "solution.json");
  const project = JSON.parse(readFileSync(file, "utf8"));
  const page = await browser.newPage({
    viewport: { width: 1280, height: 860 },
    deviceScaleFactor: 2,
  });
  try {
    let target;
    if (!project.robot && project.parts.length === 1) {
      await page.goto(`${base}/courses/${slug}/${lesson}`);
      target = page.getByTestId("block-diagram").locator("svg").first();
      // The diagram alone on the page: in the lesson it scrolls sideways between paragraphs.
      await target.evaluate((svg) => {
        const box = document.createElement("div");
        box.style =
          "position:fixed;inset:0;z-index:99;display:grid;place-items:center;background:#1c1917";
        box.append(svg);
        document.body.append(box);
      });
      target = page.locator("body > div:last-child > svg");
    } else {
      // The panels fold away so the scene or circuit fills the page.
      await page.addInitScript(() => {
        for (const k of ["parts", "code"]) localStorage.setItem(`iotsprout:collapsed:${k}`, "1");
      });
      await page.goto(`${base}/playground`);
      await page.locator('[data-part="uno"]').waitFor();
      await page.getByTestId("import-file").setInputFiles(file);
      if (project.robot) {
        await page.getByRole("tab", { name: "Sandbox" }).click();
        await page.getByRole("button", { name: "Run", exact: true }).click();
        target = page.getByTestId("scene3d");
        await target.waitFor({ timeout: 120_000 });
        await page.waitForTimeout(1500); // the models load
        if (ORBIT[slug]) {
          await page.getByText("Orbit", { exact: true }).click();
          await page.getByLabel(/^Sandbox view/).focus();
          for (const key of ORBIT[slug]) {
            await page.keyboard.press(key);
            await page.waitForTimeout(150);
          }
        }
        await page.waitForTimeout(4000);
      } else {
        target = page.getByTestId("canvas");
        await page.getByRole("button", { name: "Run", exact: true }).click();
        await page
          .locator('[data-testid=run-state][data-state="running"]')
          .waitFor({ timeout: 120_000 });
        await page.waitForTimeout(1500);
      }
    }
    await target.scrollIntoViewIfNeeded();
    let box = await target.boundingBox();
    if (!project.robot && project.parts.length > 1) {
      // Crop to the parts, with a margin.
      box = await page.evaluate(() => {
        const r = [...document.querySelectorAll("[data-testid=canvas] [data-part]")].map((e) =>
          e.getBoundingClientRect(),
        );
        const x = Math.min(...r.map((b) => b.left)) - 24;
        const y = Math.min(...r.map((b) => b.top)) - 24;
        const right = Math.max(...r.map((b) => b.right)) + 24;
        const bottom = Math.max(...r.map((b) => b.bottom)) + 24;
        return { x, y, width: right - x, height: bottom - y };
      });
    }
    const png = join(tmp, `${slug}.png`);
    // Hide what floats over the scene: the read-outs, the view switch and the zoom buttons.
    await page.addStyleTag({
      content: `[data-view="3d"]>:not(:first-child),[aria-label="Circuit view"],nextjs-portal{visibility:hidden!important}`,
    });
    // 16:9 around the middle: cut a scene to fit, widen a circuit or a diagram.
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    const fit = project.robot ? Math.min : Math.max;
    const width = fit(box.width, (box.height * 16) / 9);
    const clip = { x: cx - width / 2, y: cy - (width * 9) / 32, width, height: (width * 9) / 16 };
    await page.screenshot({ path: png, clip });
    const webp = (w, h, to) =>
      execFileSync("cwebp", ["-quiet", "-q", "80", "-resize", `${w}`, `${h}`, png, "-o", to]);
    webp(640, 360, join(out, `${slug}.webp`));
    // The home page shows the robot dog large.
    if (slug === "legged-robots") webp(1280, 720, join(out, "../robot-dog.webp"));
    console.log(`${slug}: ${lesson}`);
  } catch (e) {
    process.exitCode = 1;
    console.error(`${slug}: ${String(e).slice(0, 300)}`);
  } finally {
    await page.close();
  }
}

// Two at a time: the compiler refuses more, and the 3D scenes need the processor.
await Promise.all(
  [0, 1].map(async () => {
    for (let slug; (slug = queue.shift());) await picture(slug);
  }),
);
await browser.close();
rmSync(tmp, { recursive: true });
