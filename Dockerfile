# One image runs everything: the game server, which also serves the built client.
# Rooms are saved to SQLite in /data and restored on start. Run exactly one instance.

FROM node:24-slim AS base
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/engine/package.json packages/engine/
COPY apps/server/package.json apps/server/
COPY apps/client/package.json apps/client/

# Build the client.
FROM base AS client
RUN pnpm install --frozen-lockfile --filter @fkfc/client...
COPY packages/engine packages/engine
COPY apps/client apps/client
COPY assets/cards assets/cards
COPY assets/fonts assets/fonts
# The public address, for canonical links, link previews and the sitemap: --build-arg SITE_URL=...
ARG SITE_URL
RUN SITE_URL=$SITE_URL pnpm --filter @fkfc/client build

# Run the server, with production dependencies only. tsx runs the TypeScript directly.
FROM base
ENV NODE_ENV=production
RUN pnpm install --frozen-lockfile --prod --filter @fkfc/server...
COPY packages/engine/src packages/engine/src
COPY apps/server/src apps/server/src
COPY --from=client /app/apps/client/dist apps/client/dist
ENV PORT=8080 CLIENT_DIR=/app/apps/client/dist DB_PATH=/data/fkfc.db
# Saved rooms live in /data: mount a volume there so they survive redeploys.
# The entrypoint starts as root only to hand that volume to `node`, then runs the server as `node`.
RUN mkdir -p /data && chown node:node /data
VOLUME /data
COPY scripts/docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
EXPOSE 8080
WORKDIR /app/apps/server
ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["node", "--disable-warning=ExperimentalWarning", "--import", "tsx", "src/index.ts"]
