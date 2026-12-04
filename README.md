# Fake King Fake Crown

[![CI](https://github.com/Flvmbo/fake-king-fake-crown/actions/workflows/ci.yml/badge.svg)](https://github.com/Flvmbo/fake-king-fake-crown/actions/workflows/ci.yml)

**Play it at [fakekingfakecrown.xyz](https://fakekingfakecrown.xyz).**

An unofficial browser adaptation of _One King One Crown_, the 4–8 player game of betrayal, bribes and one
very temporary crown. Each player joins a room from their own phone or laptop; the server
enforces the rules, and cards that need talking ("vocal support", "thank the king") are
confirmed by players in the app.

Based on the official print-and-play by onecrown.store, used under CC BY-NC-SA 4.0. Free and
non-commercial. See [LICENSE.md](LICENSE.md).

## At the table

- **Your seat is remembered.** Each browser keeps a device id, so a refresh, a closed tab or a
  server restart puts the player back in the same seat with the same hand.
- **Bots** fill empty seats in the lobby, and the host can hand a dropped-out player's seat to
  one until they return.
- **Throwing dice.** When a card calls for a roll, each roller flicks their own die across a
  tray (or taps it, presses Enter, or shakes their phone); everyone sees the same throw land.
  The server decides the number. Whoever hasn't thrown after 15 seconds has it thrown for them.
  The host can switch this off in the lobby.
- **Timers** for negotiation, answering cards and, optionally, each play.
- **Spectators** can watch with the room link; hands and face-down cards stay hidden.
- Chat and quick reactions, an end-of-game recap, and a rematch with the same table.

Rooms are saved in SQLite (`DB_PATH`), with every action logged so a game can be replayed.

## Layout

| Path              | What it is                                                                                       |
| ----------------- | ------------------------------------------------------------------------------------------------ |
| `packages/engine` | Pure TypeScript rules engine, shared by server and client                                        |
| `apps/server`     | Node + Socket.IO game server (authoritative)                                                     |
| `apps/client`     | Vite + React client                                                                              |
| `assets/cards`    | Cards as SVG: text set in Montserrat Bold, illustrations traced from the PDF; plus `counts.json` |
| `assets/fonts`    | Montserrat Bold, the cards' typeface (SIL Open Font License, `OFL.txt`)                          |
| `assets/site`     | Favicon, home-screen icon and link-preview image                                                 |

## Commands

```sh
pnpm install
pnpm dev            # client on :5173, server on :3001
pnpm test           # engine and server tests
pnpm typecheck
pnpm lint
```

Needs Node 24 (see `.nvmrc`) and pnpm 10 (`corepack enable`).

To play from phones on the same Wi-Fi during development, run the client with
`pnpm --filter @fkfc/client dev --host` and open the network address it prints.

## Running in production

The server also serves the built client, so one Node process on one port is the whole game:

```sh
pnpm --filter @fkfc/client build
cd apps/server
PORT=8080 CLIENT_DIR=../client/dist pnpm start
```

| Variable          | Meaning                                                                                                                                                              |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PORT`            | Port to listen on (default 3001)                                                                                                                                     |
| `CLIENT_DIR`      | Built client to serve. Leave unset in development, where Vite serves it                                                                                              |
| `CLIENT_ORIGIN`   | Comma-separated origins allowed to connect, if the client is hosted elsewhere. Unset allows any                                                                      |
| `VITE_SERVER_URL` | At client build time: the server's URL, if it isn't the same origin                                                                                                  |
| `SITE_URL`        | At client build time: the public address (e.g. `https://example.com`), for canonical links, link previews and `sitemap.xml`. With Docker: `--build-arg SITE_URL=...` |

### Search engines

The build writes `robots.txt` and a separate `rules/index.html`, so `/rules` has its own title
and description. With `SITE_URL` set it also adds canonical links, Open Graph tags, structured
data and `sitemap.xml`. Room links (`/?room=...`) are marked `noindex`. Page titles and
descriptions live in `apps/client/src/pages.ts`. After deploying, add the site to Google Search
Console and submit `/sitemap.xml`.

`GET /health` answers `{"ok":true,...}` for health checks.

Rooms are saved to SQLite after every change and restored when the server starts, so a
restart or redeploy doesn't end games: players' phones reconnect to their seats. Each game's
setup and actions are logged too, and replaying a log rebuilds the game exactly (logs of
finished rooms are kept for 7 days). Run **one** instance; SQLite comfortably holds hundreds
of simultaneous rooms.

Players are remembered per browser: a random device id in localStorage, sent when connecting,
tells the server which seat to put them back in after a refresh or a closed tab.

### Deploying

The `Dockerfile` builds the client and runs the server with production dependencies only.
It works on any host that runs a container and supports WebSockets.

**Fly.io, from GitHub Actions.** Every push to `main` runs the checks and then deploys
(`.github/workflows/ci.yml`). The Fly config isn't kept in the repo: the workflow writes
`fly.toml` from the repository's variables with `scripts/fly-config.sh`, so a fork deploys to
its own app by setting its own. One-time setup:

```sh
fly apps create my-app
fly volumes create my_app_data --size 1 --region lhr --app my-app   # where saved rooms live
fly tokens create deploy --app my-app                               # for FLY_API_TOKEN
```

Then add these in **Settings → Environments → `production`** (create it, and limit its
deployment branches to `main`), or repository-wide in **Settings → Secrets and variables →
Actions**. The Spaceship keys must be repository secrets: the domain workflow doesn't use the
environment.

| Name                                        | Kind     | Value                                                     |
| ------------------------------------------- | -------- | --------------------------------------------------------- |
| `FLY_API_TOKEN`                             | secret   | The deploy token                                          |
| `FLY_APP`                                   | variable | The app name. Without it, pushes only run the checks      |
| `SITE_URL`                                  | variable | The public address, e.g. `https://example.com`            |
| `CANONICAL_HOST`                            | variable | Optional: other hosts (`www.`, `*.fly.dev`) redirect here |
| `FLY_REGION`, `FLY_VOLUME`                  | variable | Optional: default `lhr` and `<app>_data`                  |
| `SPACESHIP_API_KEY`, `SPACESHIP_API_SECRET` | secret   | Only for the domain workflow below                        |

To deploy by hand instead: `FLY_APP=my-app SITE_URL=https://example.com scripts/fly-config.sh > fly.toml`, then `fly deploy`.

**The domain.** With DNS at Spaceship, the **Connect domain** workflow (run it from the
Actions tab, first without "apply" to see the plan) points the domain at the app and asks Fly
for certificates. It needs a Spaceship API key with `dnsrecords:read` and `dnsrecords:write`.
Locally, the same script: copy `.env.example` to `.env`, fill it in, and run
`node --env-file=.env scripts/connect-domain.mjs --app my-app --domain example.com [--apply]`.

**Render**: create a Web Service from the repo, choose the Docker runtime, set the health
check path to `/health`, and attach a persistent disk at `/data`. Use a paid instance: free
ones sleep and have no disk.

## Contributing

Issues and pull requests are welcome. Before opening a pull request, run `pnpm lint`,
`pnpm typecheck` and `pnpm test` (CI runs the same, plus `prettier --check`). Rule
interpretations the game makes are written down in
[`packages/engine/RULINGS.md`](packages/engine/RULINGS.md); a change to how a card plays
should update it. Everything you contribute is released under the project's licence.
