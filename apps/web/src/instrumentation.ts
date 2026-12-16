import type { Instrumentation } from "next";

// Sentry is loaded only when SENTRY_DSN is set; otherwise nothing is imported or sent.
const dsn = process.env.SENTRY_DSN;
let capture: Instrumentation.onRequestError | undefined;

export async function register() {
  if (!dsn || process.env.NEXT_RUNTIME !== "nodejs") return;
  const Sentry = await import("@sentry/nextjs");
  const { sentryOptions } = await import("./features/site/sentry");
  Sentry.init(sentryOptions(dsn));
  capture = Sentry.captureRequestError;
}

export const onRequestError: Instrumentation.onRequestError = async (...args) => {
  await capture?.(...args);
};
