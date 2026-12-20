/**
 * Reads and validates course content under content/courses (layout in content/courses/README.md).
 * Every loader throws an error naming the file and every problem, so a broken lesson fails tests.
 */
import { lessonDiagrams } from "./blocks";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Checkpoints, PARTS, Project as CircuitProject } from "@iotsprout/circuit";
import { robotProjectFields } from "@iotsprout/world/spec";
import { parse as parseYaml } from "yaml";
import { z } from "zod";

// A path, not `new URL("...", import.meta.url)`, which bundlers treat as an asset import.
export const COURSES_DIR = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../../content/courses",
);

/** A lesson project: a circuit, plus a robot and its sandbox on robot lessons (T15.12). */
export const Project = CircuitProject.safeExtend(robotProjectFields);
export type Project = z.output<typeof Project>;

const Slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "use lowercase words joined by -");
const Level = z.enum(["beginner", "intermediate", "advanced"]);

export const Course = z.object({
  title: z.string().min(1),
  slug: Slug,
  summary: z.string().min(1),
  level: Level,
  /** Lesson folder names, in order. */
  lessons: z.array(Slug).min(1),
});
export type Course = z.infer<typeof Course>;

export const LessonMeta = z.object({
  title: z.string().min(1),
  slug: Slug,
  order: z.number().int().positive(),
  summary: z.string().min(1),
  durationMinutes: z.number().int().positive(),
  level: Level,
  /** Part types used in the lesson (besides the board). */
  parts: z.array(z.string().refine((t) => t in PARTS, { message: "unknown part type" })),
  goals: z.array(z.string().min(1)).min(1),
});
export type LessonMeta = z.infer<typeof LessonMeta>;

const OptionIndex = z.number().int().nonnegative();

export const QuizQuestion = z
  .object({
    question: z.string().min(1),
    options: z.array(z.string().min(1)).min(2).max(20),
    /**
     * Index of the right option, from 0 (single choice), or a list of indexes when several
     * options are right (multiple choice: the learner must pick exactly those).
     */
    answer: z.union([OptionIndex, z.array(OptionIndex).min(1)]),
    explanation: z.string().min(1),
  })
  .refine((q) => [q.answer].flat().every((a) => a < q.options.length), {
    message: "answer must be the index of one of the options",
    path: ["answer"],
  })
  .refine((q) => !Array.isArray(q.answer) || new Set(q.answer).size === q.answer.length, {
    message: "answer lists an option twice",
    path: ["answer"],
  });
export type QuizQuestion = z.infer<typeof QuizQuestion>;

/**
 * A deliberately wrong (or surprisingly fine) version of the solution, used by tests to prove
 * the checkpoints catch the lesson's typical mistakes and explain them.
 */
export const Variant = z.object({
  about: z.string().min(1),
  expect: z.enum(["pass", "fail"]),
  /** Labels of rules that must fail. */
  failing: z.array(z.string().min(1)).default([]),
  /** Text the failure reasons must contain. */
  reasonIncludes: z.array(z.string().min(1)).default([]),
  /** checkCircuit warning codes this variant must raise (default: none). */
  warnings: z.array(z.string()).default([]),
  project: Project,
});
export type Variant = z.infer<typeof Variant>;

export interface Step {
  number: number;
  title: string;
  /** Markdown of the step, without its heading. */
  body: string;
  checkpoints?: Checkpoints;
}

export interface Built {
  hex: string;
  /** Whether the stored sha256 matches the project's code. */
  fresh: boolean;
}

/** What lesson.md embeds, resolved from the lesson folder (see content/courses/README.md). */
export interface Embeds {
  /** ` ```simulator ` blocks: project name ("solution", "variants/x") → project and firmware. */
  simulators: Record<string, { project: Project; hex: string }>;
  /** `![alt](images/x.svg)`: path → data: URL, so pages need no extra route to serve it. */
  images: Record<string, string>;
}

export interface Lesson {
  dir: string;
  meta: LessonMeta;
  /** Markdown before the first step. */
  intro: string;
  steps: Step[];
  quiz: QuizQuestion[];
  start: Project;
  solution: Project;
  checkpoints: Checkpoints;
  variants: Record<string, Variant>;
  /** Precompiled firmware, keyed "start", "solution" or "variants/<name>". */
  built: Record<string, Built | undefined>;
  embeds: Embeds;
}

export const codeHash = (code: string) => createHash("sha256").update(code, "utf8").digest("hex");

function readJson<T>(file: string, schema: z.ZodType<T>): T {
  const result = schema.safeParse(JSON.parse(readFileSync(file, "utf8")));
  if (!result.success) throw new Error(`${file}:\n${z.prettifyError(result.error)}`);
  return result.data;
}

function readBuilt(base: string, code: string): Built | undefined {
  if (!existsSync(`${base}.hex`)) return undefined;
  const stored = existsSync(`${base}.sha256`) ? readFileSync(`${base}.sha256`, "utf8").trim() : "";
  return { hex: readFileSync(`${base}.hex`, "utf8"), fresh: stored === codeHash(code) };
}

/** Split lesson.md into frontmatter, intro, "## Step N: title" sections and the "## Quiz". */
export function parseLessonMarkdown(file: string, text: string) {
  const fm = /^---\n([\s\S]*?)\n---\n/.exec(text);
  if (!fm) throw new Error(`${file}: missing YAML frontmatter`);
  const meta = LessonMeta.safeParse(parseYaml(fm[1]!));
  if (!meta.success) throw new Error(`${file}:\n${z.prettifyError(meta.error)}`);

  const sections = text.slice(fm[0].length).split(/^(?=## )/m);
  const intro = sections[0]!.startsWith("## ") ? "" : sections.shift()!.trim();
  const steps: Omit<Step, "checkpoints">[] = [];
  let quiz: QuizQuestion[] | undefined;
  for (const section of sections) {
    const heading = section.slice(0, section.indexOf("\n")).trim();
    const body = section.slice(heading.length).trim();
    const step = /^## Step (\d+): (.+)$/.exec(heading);
    if (step) {
      const number = Number(step[1]);
      if (number !== steps.length + 1)
        throw new Error(`${file}: "${heading}" should be Step ${steps.length + 1}`);
      steps.push({ number, title: step[2]!, body });
    } else if (heading === "## Quiz") {
      const block = /```yaml\n([\s\S]*?)\n```/.exec(body);
      if (!block) throw new Error(`${file}: the Quiz section needs a yaml code block`);
      const parsed = z.array(QuizQuestion).min(1).safeParse(parseYaml(block[1]!));
      if (!parsed.success) throw new Error(`${file} quiz:\n${z.prettifyError(parsed.error)}`);
      quiz = parsed.data;
    } else {
      throw new Error(
        `${file}: unexpected section "${heading}" (use "## Step N: ..." or "## Quiz")`,
      );
    }
  }
  if (steps.length === 0) throw new Error(`${file}: no "## Step 1: ..." section`);
  if (!quiz) throw new Error(`${file}: missing "## Quiz" section`);
  return { meta: meta.data, intro, steps, quiz };
}

export function loadLesson(dir: string): Lesson {
  const md = parseLessonMarkdown(
    join(dir, "lesson.md"),
    readFileSync(join(dir, "lesson.md"), "utf8"),
  );
  const start = readJson(join(dir, "start.json"), Project);
  const solution = readJson(join(dir, "solution.json"), Project);
  const checkpoints = readJson(join(dir, "checkpoints.json"), Checkpoints);

  const stepsDir = join(dir, "steps");
  const stepFiles = existsSync(stepsDir) ? readdirSync(stepsDir) : [];
  for (const f of stepFiles) {
    const n = /^(\d+)\.json$/.exec(f);
    if (!n || Number(n[1]) < 1 || Number(n[1]) > md.steps.length)
      throw new Error(`${join(stepsDir, f)}: no matching "## Step ${n?.[1] ?? f}" in lesson.md`);
  }
  const steps = md.steps.map((s) => {
    const file = join(stepsDir, `${s.number}.json`);
    return existsSync(file) ? { ...s, checkpoints: readJson(file, Checkpoints) } : s;
  });

  const variantsDir = join(dir, "variants");
  const variants: Record<string, Variant> = {};
  if (existsSync(variantsDir))
    for (const f of readdirSync(variantsDir).sort())
      if (f.endsWith(".json")) variants[f.slice(0, -5)] = readJson(join(variantsDir, f), Variant);

  const built: Lesson["built"] = {
    start: readBuilt(join(dir, "start"), start.code),
    solution: readBuilt(join(dir, "solution"), solution.code),
  };
  for (const [name, v] of Object.entries(variants))
    built[`variants/${name}`] = readBuilt(join(variantsDir, name), v.project.code);

  const projects: Record<string, Project> = { start, solution };
  for (const [name, v] of Object.entries(variants)) projects[`variants/${name}`] = v.project;
  const embeds = readEmbeds(dir, [md.intro, ...md.steps.map((s) => s.body)], projects, built);

  return { dir, ...md, steps, start, solution, checkpoints, variants, built, embeds };
}

const IMAGE_TYPES: Record<string, string> = {
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  webp: "image/webp",
};
export const MAX_IMAGE_BYTES = 300_000;
export { lessonDiagrams, parseDiagram, DiagramError, type Diagram } from "./blocks";
/** ` ```simulator ` followed by one line naming a project of the lesson. */
export const SIMULATOR_BLOCK = /^```simulator\n([^\n]*)\n```$/gm;
const IMAGE_REF = /!\[[^\]]*\]\(([^)\s]*)[^)]*\)/g;

/**
 * Finds the simulators and images lesson.md embeds and checks each one: simulators name a
 * project of this lesson with up-to-date firmware; images are files in its images/ folder.
 * Nothing outside the lesson folder can be referenced, so content cannot load remote files.
 */
function readEmbeds(
  dir: string,
  texts: string[],
  projects: Record<string, Project>,
  built: Lesson["built"],
): Embeds {
  const file = join(dir, "lesson.md");
  const embeds: Embeds = { simulators: {}, images: {} };
  for (const text of texts) {
    // Block diagrams are drawn in the browser; check them here so a broken one fails the tests.
    try {
      lessonDiagrams(text);
    } catch (e) {
      throw new Error(`${file}: ${(e as Error).message}`, { cause: e });
    }
    for (const [, raw] of text.matchAll(SIMULATOR_BLOCK)) {
      const name = raw!.trim();
      const project = projects[name];
      const hex = built[name];
      if (!project)
        throw new Error(`${file}: simulator "${name}" is not start, solution or variants/<name>`);
      if (!hex?.fresh)
        throw new Error(`${file}: simulator "${name}" has no up-to-date .hex. Run build-content`);
      embeds.simulators[name] = { project, hex: hex.hex };
    }
    for (const [, src] of text.matchAll(IMAGE_REF)) {
      const m = /^images\/[a-z0-9]+(?:-[a-z0-9]+)*\.(svg|png|jpg|webp)$/.exec(src!);
      if (!m)
        throw new Error(`${file}: image "${src}" must be images/<name>.svg, .png, .jpg or .webp`);
      const path = join(dir, src!);
      if (!existsSync(path)) throw new Error(`${file}: image ${src} does not exist`);
      const bytes = readFileSync(path);
      if (bytes.length > MAX_IMAGE_BYTES)
        throw new Error(`${file}: image ${src} is over ${MAX_IMAGE_BYTES / 1000} kB`);
      embeds.images[src!] = `data:${IMAGE_TYPES[m[1]!]};base64,${bytes.toString("base64")}`;
    }
  }
  return embeds;
}

export function loadCourse(slug: string, root = COURSES_DIR) {
  const dir = join(root, slug);
  const course = readJson(join(dir, "course.json"), Course);
  if (course.slug !== slug)
    throw new Error(`${dir}/course.json: slug "${course.slug}" should be "${slug}"`);
  const lessons = course.lessons.map((name, i) => {
    const lesson = loadLesson(join(dir, name));
    if (lesson.meta.slug !== name)
      throw new Error(`${name}/lesson.md: slug "${lesson.meta.slug}" should be "${name}"`);
    if (lesson.meta.order !== i + 1)
      throw new Error(`${name}/lesson.md: order ${lesson.meta.order} should be ${i + 1}`);
    return lesson;
  });
  return { course, lessons };
}

/** Folder names of every course. */
export const courseSlugs = (root = COURSES_DIR) =>
  // Bundlers would otherwise trace the whole repo; apps include content/courses themselves.
  readdirSync(/* turbopackIgnore: true */ root, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name);
