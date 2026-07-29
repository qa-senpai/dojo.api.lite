---
name: run-dojo-api-lite
description: Build, run, test, and drive the dojo-api-lite REST API (Next.js App Router + SQLite). Use when asked to start the API, run it, hit its endpoints, verify a change works end-to-end, run its Playwright tests, or smoke-test OAuth2/courses/categories/posts routes.
---

This is a JSON REST API (no browser UI beyond the `/api/docs` Scalar page) — drive it
with `curl`/HTTP, not a browser. The primary agent path is
`.claude/skills/run-dojo-api-lite/smoke.sh`, which launches the dev server if needed and
exercises every route end-to-end. All paths below are relative to the repo root
(`dojo-api-lite/`).

## Prerequisites

Node 22 (verified against v22.17.1) and the already-vendored `node_modules/` — no OS
packages needed, `better-sqlite3`'s native addon is prebuilt for this platform. `jq` is
not required; the smoke script shells out to `node -e` for JSON extraction since Node is
already a hard dependency.

## Setup

```bash
npm install
```

`.env` needs `JWT_SECRET` (any string ≥32 chars) and optionally `DATABASE_PATH` (defaults
to `data/dojo.db`). A working `.env` is already present in this repo for local dev; if
it's missing, copy `.env.example` and fill in `JWT_SECRET`. The SQLite file at
`data/dojo.db` is created and seeded automatically on first server start — no separate
migration step.

## Build

```bash
npm run build   # next build — verified: compiles, typechecks, prerenders in ~1-2s
npm run start   # production server on :3000, same routes as dev
```

Not required for local iteration — `npm run dev` builds on the fly.

## Run (agent path)

Run the smoke harness:

```bash
.claude/skills/run-dojo-api-lite/smoke.sh
```

It checks port 3000 first: if something's already listening there, it reuses it and
leaves it running on exit; otherwise it starts `npm run dev` in the background (log at
`/tmp/dojo-api-lite.log`), waits for `/api/docs` to respond, runs the checks, then stops
only the server it started. This matters because **this project's Turbopack dev server
is a project-wide singleton** — a second `next dev` here refuses to start even on a
different port, so never launch one blindly without checking port 3000 first.

The script exercises 21 checks: all three OAuth2 grants (password/client_credentials/
refresh_token, including refresh-token rotation and reuse-rejection), `userinfo`,
`register`, public reads on courses/categories/posts, admin-only course
create→patch→delete (self-cleaning — it deletes what it creates), the 401/403 authz
paths, and the docs endpoints. It prints `ok`/`FAIL` per check and exits non-zero if
anything failed. Verified run (warm reuse): 21 passed, 0 failed in <1s. Verified cold
start (spawns `npm run dev` itself): ready in ~3s, same 21/21, then cleanly stops the
server and frees the port.

For ad hoc exploration beyond the smoke script, get a token and use it directly:

```bash
# Admin token (password grant)
TOKEN=$(curl -s -X POST localhost:3000/api/oauth/token \
  -H 'Content-Type: application/json' \
  -d '{"grant_type":"password","email":"admin@dojo.api","password":"Password1"}' \
  | node -e 'let d="";process.stdin.on("data",c=>d+=c);process.stdin.on("end",()=>console.log(JSON.parse(d).access_token))')

curl localhost:3000/api/oauth/userinfo -H "Authorization: Bearer $TOKEN"
curl -X POST localhost:3000/api/courses -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"title":"New course"}'
```

Seeded users: `admin@dojo.api` (ADMIN) / `user@dojo.api` (USER), both password
`Password1`. Seeded OAuth client: `client_test_app` /
`test-secret-do-not-use-in-production`.

Stop a server you launched by hand the same way `smoke.sh` does — `npm start`/`npm run
dev`'s own PID (`$!`) is the npm wrapper, which doesn't forward signals to the `next-server`
it spawns:

```bash
lsof -ti:3000 -sTCP:LISTEN | xargs -r kill
```

## Run (human path)

```bash
npm run dev
```

Opens the Turbopack dev server on `http://localhost:3000`; browse
`http://localhost:3000/api/docs` for the interactive Scalar UI. Ctrl-C to stop (or use
the `lsof` kill above if it's backgrounded).

## Test

```bash
npm run test
```

Runs the full Playwright HTTP suite (`tests/`) against a real server — no mocking.
Verified: 39 tests pass in ~6s. `playwright.config.ts` targets port 3000 with
`reuseExistingServer: true` for the same singleton-dev-server reason as above: if
nothing's listening it spawns `npm run dev` itself and tears it down after; if something
is, it reuses it and leaves it running. Run one file or one test with
`npx playwright test tests/courses/list.spec.ts` or `npx playwright test -g "<name>"`.

---

## Gotchas

- **Turbopack dev server is a project-wide singleton.** A second `next dev` in this
  directory refuses to start even when targeting a different port. Always check
  `lsof -ti:3000 -sTCP:LISTEN` before launching one — this is why `smoke.sh` and
  `playwright.config.ts` both reuse-or-launch instead of launching unconditionally.
- **`npm run lint` is currently broken** — there's no `eslint.config.js`/`.mjs`/`.cjs` in
  the repo (confirmed: `find . -maxdepth 1 -iname "eslint*"` finds nothing, and it's
  never existed in git history) even though `eslint`/`eslint-config-next` are installed
  and `package.json` has a `lint` script. Running it fails immediately with "ESLint
  couldn't find an eslint.config.(js|mjs|cjs) file." Not something to fix as a side
  effect of an unrelated task — flag it instead.
- **`GET /api/courses` with unparseable `page`/`limit`** (e.g. `?page=notanumber`)
  returns `200` with an *empty* page (`{"data":[],"pagination":{"page":null,...}}`), not
  a 400/500 — verified this returns exactly that shape. This is a documented intentional
  quirk (see `CLAUDE.md`), not a bug to fix.
- **`npm run dev` has been observed to silently strip `transpilePackages: ['jose']` from
  `next.config.ts`** on a first run (per `CLAUDE.md`). It was intact after every `npm run
  dev` / `npm run build` / `npm run start` run in this session, but if you're setting up
  Jest or another runner that needs to load `jose`, run `git diff next.config.ts`
  afterward and restore the line if it's gone.
- **Registering a user or leaving a course/post behind is not fully reversible via the
  API** — there's no `DELETE /api/auth/*`. `smoke.sh` deletes the course it creates but
  the user it registers (unique email per run, `smoke-$$-<timestamp>@dojo.api`) persists
  in `data/dojo.db`. Harmless for a teaching DB, just don't expect repeated runs to leave
  zero trace.

## Troubleshooting

- **`smoke.sh` fails at "server did not become ready within 60s"**: check
  `/tmp/dojo-api-lite.log` — most likely `better-sqlite3`'s native binding doesn't match
  the current Node/platform (reinstall with `npm install` on this machine) or port 3000
  is held by something that isn't answering `/api/docs` (check
  `lsof -ti:3000 -sTCP:LISTEN`, kill it, retry).
- **`ESLint couldn't find an eslint.config.(js|mjs|cjs) file`**: see Gotchas above — this
  is a pre-existing repo issue, not something your change broke.
