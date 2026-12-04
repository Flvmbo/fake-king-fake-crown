#!/bin/sh
# Writes the Fly.io config (fly.toml) for one deployment to stdout. fly.toml isn't kept in the
# repo: each deployment's app name and address come from the environment instead (in GitHub
# Actions, from the repository's variables).
#
#   FLY_APP=my-app SITE_URL=https://example.com scripts/fly-config.sh > fly.toml
#
# FLY_APP          the Fly app (required)
# SITE_URL         the public address, for canonical links, link previews and sitemap.xml
# CANONICAL_HOST   if set, other hosts (www., <app>.fly.dev) redirect here
# FLY_REGION       default lhr
# FLY_VOLUME       the volume holding saved rooms; default <app>_data
#
# Before the first deploy: fly apps create <app>, then
# fly volumes create <volume> --size 1 --region <region> --app <app>.
set -eu

: "${FLY_APP:?Set FLY_APP to the Fly app name}"
REGION="${FLY_REGION:-lhr}"
VOLUME="${FLY_VOLUME:-$(printf '%s' "$FLY_APP" | tr -- '-' '_')_data}"

cat <<EOF
# Written by scripts/fly-config.sh. Don't edit: change the variables instead.
# One machine, always on: rooms are saved to SQLite on the volume and restored after a deploy.

app = "$FLY_APP"
primary_region = "$REGION"

[build]
  [build.args]
    SITE_URL = "${SITE_URL:-}"

[env]
  PORT = "8080"
  DB_PATH = "/data/fkfc.db"
EOF
if [ -n "${CANONICAL_HOST:-}" ]; then
  printf '  CANONICAL_HOST = "%s"\n' "$CANONICAL_HOST"
fi
cat <<EOF

[mounts]
  source = "$VOLUME"
  destination = "/data"

[http_service]
  internal_port = 8080
  force_https = true
  auto_stop_machines = "off"
  auto_start_machines = true
  min_machines_running = 1

  [[http_service.checks]]
    grace_period = "10s"
    interval = "30s"
    method = "GET"
    path = "/health"
    timeout = "5s"

[[vm]]
  size = "shared-cpu-1x"
  memory = "256mb"
EOF
