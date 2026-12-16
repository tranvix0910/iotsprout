// Browser error reports, only when NEXT_PUBLIC_SENTRY_DSN is set at build time. The SDK is
// a separate chunk fetched after the page is interactive, so it never slows the first load.
const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
if (dsn) {
  void Promise.all([import("@sentry/nextjs"), import("./features/site/sentry")]).then(
    ([Sentry, { sentryOptions }]) => Sentry.init(sentryOptions(dsn)),
  );
}
