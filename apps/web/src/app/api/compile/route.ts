import { proxyCompile } from "@/features/editor/compileProxy";

// Compiler failures go to Sentry from here, only when SENTRY_DSN is set.
const report = process.env.SENTRY_DSN
  ? (message: string) =>
      void import("@sentry/nextjs").then((Sentry) => Sentry.captureMessage(message, "error"))
  : undefined;

/** Compiles a sketch through the compiler service. The browser never calls the compiler itself. */
export async function POST(request: Request) {
  return proxyCompile(
    request,
    { avr: process.env.COMPILER_URL, esp32: process.env.ESP32_COMPILER_URL },
    fetch,
    report,
  );
}
