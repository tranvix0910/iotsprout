#!/bin/sh
# Runs on the server (docs/DEPLOY.md): pulls the images for one commit, applies database
# migrations, and only then replaces the running containers. Usage: release.sh <tag>
set -eu
TAG="${1:?usage: release.sh <image tag>}"
cd "$(dirname "$0")"
export IMAGE_TAG="$TAG"
compose() { docker compose --env-file .env "$@"; }

compose pull --quiet
# Migrations run in a one-off container from the new web image. If they fail the script
# stops here and the old version keeps serving.
compose run --rm --no-deps -T web node /app/migrate/migrate.mjs
compose up -d --remove-orphans --wait --wait-timeout 120
echo "$TAG" > .released
docker image prune -f --filter "until=168h" >/dev/null
echo "Released $TAG."
