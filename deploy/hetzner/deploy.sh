#!/usr/bin/env bash
# Builds, migrates and restarts the stack on the dev server. Run by .github/workflows/deploy.yml after the code is
# uploaded, as a file (not from stdin): `docker compose run/exec` read stdin, and a script piped through stdin was
# cut off right after the migration, so the app containers kept running old images.
set -euo pipefail

cd "$DEPLOY_PATH"
bash deploy/hetzner/init-env.sh
COMPOSE="docker compose -f deploy/docker-compose.prod.yml --env-file /opt/sffl/.env.production"

# The API and the worker run as this (deploy) user instead of root: it owns /opt/sffl/secrets, so they can read the
# keys there. Also kept in .env.production for compose commands run by hand.
export SFFL_UID SFFL_GID
SFFL_UID="$(id -u)"
SFFL_GID="$(id -g)"
grep -q '^SFFL_UID=' /opt/sffl/.env.production \
  || printf '\n# Backend containers run as the deploy user (deploy.sh)\nSFFL_UID=%s\nSFFL_GID=%s\n' "$SFFL_UID" "$SFFL_GID" \
    >> /opt/sffl/.env.production \
  || echo "::warning::Could not add SFFL_UID/SFFL_GID to /opt/sffl/.env.production"

$COMPOSE build
$COMPOSE up -d postgres valkey storage-perms storage storage-init mailpit
$COMPOSE run --rm -T migrate </dev/null
# Always recreate the app containers so they run the images built above.
$COMPOSE up -d --remove-orphans --force-recreate backend worker frontend
# The Caddyfile is mounted as a single file and rsync replaces it, so a running Caddy keeps the old one: recreate it
# when the file changed (certificates stay in the caddy_data volume).
if $COMPOSE exec -T caddy cat /etc/caddy/Caddyfile </dev/null 2>/dev/null | cmp -s - deploy/Caddyfile; then
  $COMPOSE up -d caddy
else
  $COMPOSE up -d --force-recreate caddy
fi
$COMPOSE ps

# Every page in frontend/app must be in the running frontend build (guards against a stale image).
MISSING=""
for page in $(find frontend/app -name page.tsx | sed -e 's#^frontend/app##' -e 's#page.tsx$##'); do
  $COMPOSE exec -T frontend test -e "frontend/.next/server/app${page}page.js" </dev/null || MISSING="$MISSING $page"
done
if [ -n "$MISSING" ]; then
  echo "::error::Frontend build is missing pages:$MISSING"
  exit 1
fi
echo "Frontend pages OK"

# The running backend must be the image built above.
BUILT="$(docker image inspect sffl-backend:latest --format '{{.Id}}')"
RUNNING="$(docker inspect "$($COMPOSE ps -q backend)" --format '{{.Image}}')"
if [ "$BUILT" != "$RUNNING" ]; then
  echo "::error::The backend container does not run the image that was just built."
  exit 1
fi
echo "Backend image OK"

# As the deploy user, the backend must still read the server files it is given (Vertex key, packshots).
if ! $COMPOSE exec -T backend sh -c '
  for f in "$GOOGLE_APPLICATION_CREDENTIALS" "$PRODUCT_REFERENCE_IMAGE" "$PRODUCT_REFERENCE_IMAGE_PAST"; do
    case "$f" in /*) if [ -e "$f" ] && [ ! -r "$f" ]; then echo "not readable: $f"; exit 1; fi;; esac
  done' </dev/null; then
  echo "::error::The backend (user $SFFL_UID) cannot read a file in /opt/sffl/secrets."
  exit 1
fi
echo "Secrets readable"

docker image prune -f
# Build cache older than a week (the cache of recent builds keeps deploys fast).
docker builder prune -f --filter until=168h >/dev/null
echo "DEPLOY_COMPLETE"
