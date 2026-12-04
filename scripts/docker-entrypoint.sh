#!/bin/sh
# Starts the server as the unprivileged `node` user. A volume mounted at /data (such as Fly's)
# is owned by root, so while still root, hand it to `node` first.
set -e
if [ "$(id -u)" = "0" ]; then
  mkdir -p /data
  chown -R node:node /data
  exec setpriv --reuid=node --regid=node --init-groups "$@"
fi
exec "$@"
