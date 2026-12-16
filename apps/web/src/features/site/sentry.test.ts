import type { ErrorEvent } from "@sentry/nextjs";
import { describe, expect, it } from "vitest";
import { scrub, sentryOptions } from "./sentry";

describe("Sentry scrubbing", () => {
  it("drops the user, cookies, headers, query and body", () => {
    const event = scrub({
      type: undefined,
      message: "boom",
      user: { ip_address: "1.2.3.4", email: "a@b.c" },
      request: {
        url: "https://iotsprout.com/playground",
        cookies: { session: "x" },
        headers: { cookie: "session=x" },
        query_string: "token=1",
        data: '{"code":"secret"}',
      },
    } as ErrorEvent);
    expect(event.user).toBeUndefined();
    expect(event.request).toEqual({ url: "https://iotsprout.com/playground" });
    expect(event.message).toBe("boom");
  });

  it("never sends default PII", () => {
    expect(sentryOptions("https://k@o1.ingest.sentry.io/1").sendDefaultPii).toBe(false);
  });
});
