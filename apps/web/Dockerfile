# Production image for the web app. Build from the repo root:
#   docker build -f apps/web/Dockerfile -t iotsprout-web .
# NEXT_PUBLIC_* values and SITE_URL are inlined at build time (pages are prerendered), so
# pass them as build args; secrets (DATABASE_URL, AUTH_SECRET, ...) are runtime env only.
FROM node:24-alpine AS build
RUN corepack enable
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json .npmrc* ./
COPY apps/web/package.json apps/web/
COPY packages/circuit/package.json packages/circuit/
COPY packages/config/package.json packages/config/
COPY packages/content/package.json packages/content/
COPY packages/grader/package.json packages/grader/
COPY packages/migrate/package.json packages/migrate/
COPY packages/robot/package.json packages/robot/
COPY packages/sim-core/package.json packages/sim-core/
COPY packages/world/package.json packages/world/
COPY services/mqtt/package.json services/mqtt/
RUN pnpm install --frozen-lockfile --filter @iotsprout/web... --filter @iotsprout/migrate \
      --ignore-scripts
COPY apps/web apps/web
COPY packages packages
# The web app imports the broker's token helpers (@iotsprout/mqtt/token).
COPY services/mqtt/src services/mqtt/src
COPY content content
ARG SITE_URL
ARG DEPLOY_ENV=production
ARG NEXT_PUBLIC_PLAUSIBLE_DOMAIN
ARG NEXT_PUBLIC_PLAUSIBLE_SRC
ARG NEXT_PUBLIC_SENTRY_DSN
# Only for the CSP, when the broker's or esp32-sim's WebSocket is on another host than the site.
ARG MQTT_WS_URL
ARG ESP32_SIM_URL
ENV NEXT_TELEMETRY_DISABLED=1 SITE_URL=$SITE_URL DEPLOY_ENV=$DEPLOY_ENV \
    NEXT_PUBLIC_PLAUSIBLE_DOMAIN=$NEXT_PUBLIC_PLAUSIBLE_DOMAIN \
    NEXT_PUBLIC_PLAUSIBLE_SRC=$NEXT_PUBLIC_PLAUSIBLE_SRC \
    NEXT_PUBLIC_SENTRY_DSN=$NEXT_PUBLIC_SENTRY_DSN
# The deployment id adds ?dpl= to asset URLs. A worker runs under the CSP cached with its script, and
# Turbopack's worker script keeps its name across builds, so without it browsers keep the old CSP.
RUN NEXT_DEPLOYMENT_ID=$(date +%s) MQTT_WS_URL=$MQTT_WS_URL ESP32_SIM_URL=$ESP32_SIM_URL \
      pnpm --filter @iotsprout/web build
# The migration runner (packages/migrate) with only its own dependencies, from the lockfile.
RUN pnpm --filter @iotsprout/migrate deploy --prod --legacy --ignore-scripts /migrate \
 && cp -r apps/web/drizzle /migrate/drizzle

FROM node:24-alpine
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
WORKDIR /app
COPY --from=build --chown=node /repo/apps/web/.next/standalone ./
COPY --from=build --chown=node /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=node /repo/apps/web/public ./apps/web/public
COPY --from=build --chown=node /migrate ./migrate
ENV MIGRATIONS_DIR=/app/migrate/drizzle
USER node
EXPOSE 3000
# The server reads content/ relative to apps/web, like `next start` in the repo.
WORKDIR /app/apps/web
CMD ["node", "server.js"]
# Migrations: docker run --rm -e DATABASE_URL=... iotsprout-web node /app/migrate/migrate.mjs
