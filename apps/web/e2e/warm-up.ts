import type { FullConfig } from "@playwright/test";

/**
 * `next dev` compiles a route the first time it is requested, which can take longer than an
 * assertion's 5 s timeout on a CI runner. Request every route once before the tests run (the
 * web server is already up when global setup starts), so the tests measure the app, not the
 * compiler. Failures are ignored here: the tests themselves report broken pages.
 */
export const WARM_ROUTES = [
  "/",
  "/playground",
  "/projects",
  "/dashboard",
  "/courses",
  "/courses/arduino-basics",
  "/courses/arduino-basics/09-servo",
  "/certificates/warm-up",
  "/signin",
  "/signin/check-email",
  "/search?q=servo",
  "/settings",
  "/classes",
  "/join",
  "/admin",
  "/teach",
  "/forbidden",
  "/u/warm-up",
  "/legal/privacy",
  "/api/auth/session",
  "/api/progress",
  "/api/search?q=servo",
  "/api/dashboard",
  "/api/mqtt/token",
  "/api/mqtt/check",
  "/api/me/settings",
];

export default async function warmUp(config: FullConfig) {
  const base = config.projects[0]?.use.baseURL;
  if (!base) return;
  const started = Date.now();
  const queue = [...WARM_ROUTES];
  const worker = async () => {
    for (let path = queue.shift(); path; path = queue.shift()) {
      const signal = AbortSignal.timeout(120_000);
      await fetch(new URL(path, base), { redirect: "manual", signal })
        .then((r) => r.arrayBuffer())
        .catch(() => undefined);
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  console.log(
    `Warmed ${WARM_ROUTES.length} routes in ${Math.round((Date.now() - started) / 1000)} s`,
  );
}
