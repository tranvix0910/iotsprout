import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/SiteFooter";
import { MiniDemo } from "@/features/landing/MiniDemo";
import { catalog } from "@/features/lessons/catalog";

export const metadata: Metadata = {
  title: { absolute: "IoTSprout: learn IoT by wiring, coding and simulating in your browser" },
  alternates: { canonical: "/" },
};

const STEPS = [
  {
    n: "01",
    verb: "Wire",
    body: "Drag an Arduino, LEDs, buttons and sensors onto the canvas and connect them pin to pin.",
    code: "uno.13 → r1 → led1.A",
  },
  {
    n: "02",
    verb: "Code",
    body: "Write a real Arduino sketch in a full editor with autocomplete and clear error messages.",
    code: "digitalWrite(LED, HIGH);",
  },
  {
    n: "03",
    verb: "Run",
    body: "Press Run. The sketch is compiled and runs on a simulated chip, cycle by cycle, in your browser.",
    code: "16 MHz · ATmega328P",
  },
];

export default function Home() {
  const courses = catalog();
  const demoHex = courses
    .flatMap((c) => c.lessons)
    .find((l) => l.id === "arduino-basics/10-traffic-light")?.lesson.built.solution?.hex;

  return (
    <>
      <header className="mx-auto flex w-full max-w-6xl items-center gap-6 px-6 py-5">
        <Link href="/" className="flex items-center gap-2 font-semibold text-stone-50">
          <span aria-hidden="true" className="size-2.5 rounded-full bg-sprout" />
          IoTSprout
        </Link>
        <nav aria-label="Main" className="ml-auto flex items-center gap-5 text-sm text-stone-300">
          <Link href="/courses" className="hover:text-stone-50">
            Courses
          </Link>
          <Link href="/playground" className="hover:text-stone-50">
            Playground
          </Link>
          <Link href="/signin" className="hover:text-stone-50">
            Sign in
          </Link>
        </nav>
      </header>

      <main className="flex-1">
        <section className="relative">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(#57534e_1px,transparent_1px)] [background-size:22px_22px] opacity-25 [mask-image:linear-gradient(to_bottom,black,transparent_85%)]"
          />
          <div className="relative mx-auto grid w-full max-w-6xl gap-12 px-6 pb-20 pt-10 lg:grid-cols-[1.05fr_1fr] lg:items-center lg:pt-16">
            <div>
              <p className="font-mono text-xs text-sprout">
                <span className="text-stone-400">{"// "}</span>no board, no install, no account
              </p>
              <h1 className="mt-4 text-5xl font-bold leading-[1.02] tracking-tight text-stone-50 sm:text-6xl">
                Build your first
                <br />
                IoT project
                <br />
                <span className="text-sprout">in the browser.</span>
              </h1>
              <p className="mt-6 max-w-md text-lg leading-relaxed text-stone-300">
                Wire a circuit, write real Arduino code and watch it run on a simulated chip. Ten
                short lessons take you from a blinking LED to a working traffic light.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link
                  href="/courses/arduino-basics/01-blink"
                  className="rounded-lg bg-sprout px-5 py-3 font-semibold text-ink transition-colors hover:bg-sprout-deep"
                >
                  Start lesson 1: Blink
                </Link>
                <Link
                  href="/playground"
                  className="rounded-lg border border-stone-600 px-5 py-3 font-medium text-stone-100 transition-colors hover:border-stone-300"
                >
                  Open the playground
                </Link>
              </div>
            </div>
            {demoHex ? (
              <MiniDemo hex={demoHex} />
            ) : (
              <p className="text-stone-400">The live demo is not built yet.</p>
            )}
          </div>
        </section>

        <section aria-labelledby="how" className="border-y border-stone-800 bg-[#171412]">
          <div className="mx-auto w-full max-w-6xl px-6 py-16">
            <h2 id="how" className="text-sm font-semibold text-stone-400">
              How every lesson works
            </h2>
            <ol className="mt-8 grid gap-px overflow-hidden rounded-xl border border-stone-800 bg-stone-800 md:grid-cols-3">
              {STEPS.map((s) => (
                <li key={s.n} className="flex flex-col gap-3 bg-[#171412] p-6">
                  <p className="font-mono text-xs text-stone-400">{s.n}</p>
                  <h3 className="text-2xl font-bold text-stone-50">{s.verb}</h3>
                  <p className="leading-relaxed text-stone-300">{s.body}</p>
                  <p className="mt-auto pt-2 font-mono text-xs text-signal">{s.code}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section aria-labelledby="courses" className="mx-auto w-full max-w-6xl px-6 py-20">
          <div className="flex items-end justify-between gap-4">
            <h2 id="courses" className="text-3xl font-bold tracking-tight text-stone-50">
              Courses
            </h2>
            <Link href="/courses" className="text-sm text-sprout hover:text-signal">
              All courses →
            </Link>
          </div>
          {courses.map(({ course, lessons, durationMinutes }) => (
            <article
              key={course.slug}
              className="mt-8 grid gap-8 rounded-2xl border border-stone-800 p-6 sm:p-8 lg:grid-cols-[1fr_1.3fr]"
            >
              <div>
                <p className="font-mono text-xs text-stone-400">
                  <span className="capitalize">{course.level}</span> · {lessons.length} lessons ·
                  about {Math.round(durationMinutes / 60)} hours
                </p>
                <h3 className="mt-2 text-2xl font-bold text-stone-50">
                  <Link href={`/courses/${course.slug}`} className="hover:text-sprout">
                    {course.title}
                  </Link>
                </h3>
                <p className="mt-3 leading-relaxed text-stone-300">{course.summary}</p>
                <Link
                  href={`/courses/${course.slug}/${lessons[0]!.slug}`}
                  className="mt-6 inline-block rounded-lg bg-stone-100 px-4 py-2 text-sm font-semibold text-ink hover:bg-white"
                >
                  Start the course
                </Link>
              </div>
              <ol className="grid gap-x-6 sm:grid-cols-2">
                {lessons.map((l) => (
                  <li key={l.id} className="border-b border-stone-800/80">
                    <Link
                      href={`/courses/${course.slug}/${l.slug}`}
                      className="flex items-baseline gap-3 py-2.5 text-stone-200 hover:text-sprout"
                    >
                      <span className="font-mono text-xs text-stone-400">
                        {String(l.lesson.meta.order).padStart(2, "0")}
                      </span>
                      {l.lesson.meta.title}
                    </Link>
                  </li>
                ))}
              </ol>
            </article>
          ))}
        </section>

        <section className="mx-auto w-full max-w-6xl px-6 pb-24">
          <div className="flex flex-col items-start gap-6 rounded-2xl bg-sprout px-8 py-10 text-ink sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-3xl font-bold tracking-tight">Your LED is waiting.</h2>
              <p className="mt-2 max-w-md text-ink/80">
                Lesson 1 takes about twenty minutes. Progress is saved in your browser, or in your
                account if you sign in.
              </p>
            </div>
            <Link
              href="/courses/arduino-basics/01-blink"
              className="shrink-0 rounded-lg bg-ink px-5 py-3 font-semibold text-sprout hover:bg-stone-800"
            >
              Start learning
            </Link>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
