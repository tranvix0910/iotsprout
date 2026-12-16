#!/bin/sh
# Preview deployments on the production VM (docs/DEPLOY.md, "Previews").
#   preview.sh up <pr number> <image tag>   start or update pr-<n>.<PREVIEW_DOMAIN>
#   preview.sh down <pr number>             stop it and drop its database
# Each preview has its own web container and its own database on the managed server
# (PREVIEW_DATABASE_ADMIN_URL), shares the production compiler, and is never indexed.
set -eu
cmd="${1:?usage: preview.sh up|down <pr> [tag]}"
pr="${2:?pr number}"
case "$pr" in *[!0-9]*) echo "pr must be a number" >&2; exit 1 ;; esac
cd "$(dirname "$0")"
set -a
# shellcheck source=/dev/null
. ./.env
set +a
: "${PREVIEW_DOMAIN:?set PREVIEW_DOMAIN in .env}" "${PREVIEW_DATABASE_ADMIN_URL:?set PREVIEW_DATABASE_ADMIN_URL in .env}"
name="iotsprout-pr-$pr"
db="preview_pr_$pr"
host="pr-$pr.$PREVIEW_DOMAIN"
psql() { docker run --rm -i --network iotsprout_edge postgres:17.11-alpine psql -v ON_ERROR_STOP=1 -q "$PREVIEW_DATABASE_ADMIN_URL" "$@"; }

case "$cmd" in
up)
  tag="${3:?image tag}"
  image="$IMAGE_PREFIX/web-preview:$tag"
  psql -tc "select 1 from pg_database where datname='$db'" | grep -q 1 || psql -c "create database $db"
  url=$(printf '%s' "$PREVIEW_DATABASE_ADMIN_URL" | sed -E "s#/[^/?]+(\?|$)#/$db\1#")
  docker pull -q "$image" >/dev/null
  docker run --rm --network iotsprout_edge -e DATABASE_URL="$url" "$image" node /app/migrate/migrate.mjs
  docker rm -f "$name" >/dev/null 2>&1 || true
  docker run -d --name "$name" --restart unless-stopped --network iotsprout_edge \
    --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges:true \
    --memory 512m --cpus 0.5 \
    -e DATABASE_URL="$url" -e AUTH_SECRET="$PREVIEW_AUTH_SECRET" -e AUTH_URL="https://$host" \
    -e COMPILER_URL=http://compiler-gateway:8000 "$image" >/dev/null
  # Caddy picks the preview up by name (see Caddyfile, "Previews").
  echo "Preview: https://$host"
  ;;
down)
  docker rm -f "$name" >/dev/null 2>&1 || true
  psql -c "drop database if exists $db with (force)"
  echo "Removed $host."
  ;;
*) echo "unknown command $cmd" >&2; exit 1 ;;
esac
