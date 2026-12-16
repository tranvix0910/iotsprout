/**
 * Sentry settings shared by the server and browser setups. Reports carry the error and the
 * page, never addresses, cookies, request bodies or sketch code (privacy policy, "Error reports").
 */
import type { ErrorEvent } from "@sentry/nextjs";

export function scrub(event: ErrorEvent): ErrorEvent {
  delete event.user;
  if (event.request) {
    delete event.request.cookies;
    delete event.request.data;
    delete event.request.headers;
    delete event.request.query_string;
  }
  return event;
}

export const sentryOptions = (dsn: string) => ({
  dsn,
  environment: process.env.DEPLOY_ENV ?? process.env.NODE_ENV,
  sendDefaultPii: false,
  tracesSampleRate: 0,
  beforeSend: scrub,
});
