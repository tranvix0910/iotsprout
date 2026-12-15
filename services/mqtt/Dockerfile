# Build from the repo root: docker build -f services/mqtt/Dockerfile -t iotsprout-mqtt .
FROM node:24-alpine AS build
RUN corepack enable
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY packages/config/package.json packages/config/
COPY packages/sim-core/package.json packages/sim-core/
COPY services/mqtt/package.json services/mqtt/
COPY services/mqtt/src services/mqtt/src
# Production dependencies only, resolved from the lockfile.
RUN pnpm --filter @iotsprout/mqtt deploy --prod --legacy --ignore-scripts /app

FROM node:24-alpine
WORKDIR /app
COPY --from=build --chown=node /app ./
RUN rm -rf src/*.test.ts
USER node
ENV NODE_ENV=production
# 8883 MQTT over TLS, 8080 MQTT over WebSocket (path /mqtt). Plain TCP only if MQTT_TCP_PORT is set.
EXPOSE 8883 8080
CMD ["node", "src/main.ts"]
