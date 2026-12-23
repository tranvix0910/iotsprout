/**
 * The robotics theory courses (T15.34): every lesson renders, the /robotics learning path links
 * every robotics course in order, and with COMPILER_URL a theory lesson grades in the browser.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ROBOT_COURSES, robotLevel } from "@iotsprout/robot/robot-types";
import { expect, test, type Page } from "@playwright/test";

const THEORY = [
  "robotics-fundamentals",
  "drone-and-aircraft-fundamentals",
  "marine-fundamentals",
  "simulation-to-real-hardware",
];
const course = (slug: string) =>
  JSON.parse(
    readFileSync(join(__dirname, "../../../content/courses", slug, "course.json"), "utf8"),
  ) as { title: string; lessons: string[] };

const watchErrors = (page: Page) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  return errors;
};

test.describe("robotics theory courses", () => {
  test("the learning path lists every robotics course in order under its level", async ({
    page,
  }) => {
    await page.goto("/robotics");
    for (const level of ["beginner", "intermediate", "advanced"] as const) {
      const want = ROBOT_COURSES.filter((c) => robotLevel(c.wave) === level).map((c) => c.title);
      const items = page.getByTestId(`path-${level}`).getByRole("listitem");
      await expect(items).toHaveCount(want.length);
      const got = await items.allInnerTexts();
      want.forEach((t, i) => expect(got[i]).toContain(t));
    }
    for (const slug of THEORY)
      await expect(
        page.getByTestId(/^path-/).getByRole("link", { name: course(slug).title }),
      ).toHaveAttribute("href", `/courses/${slug}`);
  });

  test("every theory lesson renders its steps and quiz", async ({ page }) => {
    test.setTimeout(240_000);
    const errors = watchErrors(page);
    for (const slug of THEORY) {
      const c = course(slug);
      await page.goto(`/courses/${slug}`);
      await expect(page.getByRole("main").getByRole("heading", { name: c.title })).toBeVisible();
      await expect(page.getByTestId("lesson-list").getByRole("listitem")).toHaveCount(
        c.lessons.length,
      );
      for (const lesson of c.lessons) {
        const res = await page.goto(`/courses/${slug}/${lesson}`);
        expect(res?.status(), lesson).toBe(200);
        await expect(page.getByTestId("step"), lesson).toBeVisible();
        await expect(
          page.getByTestId("step").getByRole("heading", { name: /^Step 1:/ }),
        ).toBeVisible();
      }
    }
    expect(errors).toEqual([]);
  });
});

test.describe("grading a theory lesson", () => {
  test.skip(!process.env.COMPILER_URL, "needs COMPILER_URL (the compiler service)");
  test.setTimeout(120_000);

  test("Check my work fails the start and passes the solution", async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto("/courses/robotics-fundamentals/03-wheeled-kinematics");
    await expect(page.getByTestId("canvas")).toBeVisible({ timeout: 60_000 });
    const steps = 3;
    for (let i = 1; i < steps; i++)
      await page.getByRole("button", { name: "Next", exact: true }).click();
    await page.getByRole("button", { name: "Check my work" }).click();
    const result = page.getByTestId("check-result");
    await expect(result).toContainText(/\d of \d checks passed/, { timeout: 60_000 });
    await expect(result).toContainText("Serial output does not contain");

    await page.getByRole("button", { name: "Show a hint" }).click();
    page.once("dialog", (d) => void d.accept());
    await page.getByRole("button", { name: "Load the solution" }).click();
    await page.getByRole("button", { name: "Check my work" }).click();
    await expect(result).toContainText("All checks passed. Lesson complete!", { timeout: 60_000 });
    await expect(page.getByTestId("check-list")).toContainText(
      "A 1 m Ackermann turn steers the wheels 15.8° and 13.5°",
    );
    expect(errors).toEqual([]);
  });
});
