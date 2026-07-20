# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A teaching cut of a larger `dojo.api` project: a REST API demonstrating OAuth2 + JWT auth, kept deliberately at ~1/4 of the full endpoint surface. Prisma was stripped out, but the data is real: **it lives in a SQLite file (`data/dojo.db`) via `better-sqlite3` and survives server restarts.** Auth is not mocked either — real bcrypt verification, real JWT signing, real refresh-token rotation.

Docs and READMEs are written in Ukrainian; code and code comments are in English.

## Commands

```bash
npm run dev        # next dev --turbopack
npm run build
npm run lint        # eslint (flat config via eslint-config-next)
npm run test:e2e    # playwright test — boots `npm run dev` itself, don't start it separately
```

Run a single spec or test with Playwright's own flags, e.g. `npm run test:e2e -- tests/tests/oauth-token.spec.ts -g "refresh_token"`.

Interactive API docs run at `http://localhost:3000/api/docs` (Scalar UI).

## Environment

`JWT_SECRET` is required — [src/lib/jwt.ts](src/lib/jwt.ts) throws at call time if it is unset. `.env` is gitignored but present locally with a working dev value; `.env.example` documents it.

`DATABASE_PATH` is optional and defaults to `data/dojo.db`, resolved against the project root. The whole `data/` directory is gitignored, WAL sidecars included. **To get a pristine seeded store, `rm -rf data/` and restart** — schema and seed are re-applied on the next connection.

## Architecture

### Two auth layers, and they do different jobs

This split is the single most misunderstood part of the codebase:

1. **[src/proxy.ts](src/proxy.ts)** — Next.js 16 renamed `middleware.ts` to `proxy.ts`; this is that file. It matches `/api/:path*` and does a **presence check only**: 401 if there is no `Bearer` header on a non-public path. It never verifies the token.
2. **Route handlers** — `requireAuth()` / `requireAdmin()` from [src/lib/auth.ts](src/lib/auth.ts) do the actual verification, wrapped in `try/catch` piping through `errorResponse()`.

Never rely on the proxy alone for authorization. Conversely, **any new route must be checked against the proxy's public allowlist** — the public-GET matcher uses a single-segment regex (`/^\/api\/courses\/[^/]+$/`), so nested paths like `/api/courses/{id}/chapters` will 401 anonymously until the matcher is widened. This is the most commonly missed step when adding endpoints.

### Data access

Two files, and the split matters:

1. **[src/lib/sqlite.ts](src/lib/sqlite.ts)** — connection, schema DDL and seed. Opens the file, sets WAL, runs `CREATE TABLE IF NOT EXISTS`, then seeds **only when the `users` table is empty**. The connection is cached on `globalThis` because Next dev re-evaluates modules on hot reload and would otherwise leak a new handle per reload.
2. **[src/lib/db.ts](src/lib/db.ts)** — the data access layer. Route handlers import from here and never touch `db` directly.

The helpers deliberately mirror Prisma call shapes — `toListItem` ≈ `findMany({ include: { categories, _count } })`, `toDetail` ≈ `findUnique({ include: ... })`, `toScalar` ≈ a bare `create()`/`update()` with no `include`. Preserving that distinction is what keeps the demo faithful to the full version.

Conventions inside `db.ts`: columns are `snake_case` and mapped to `camelCase` at the boundary; booleans are stored as `INTEGER` 0/1; dates as ISO `TEXT` and returned as `Date`. Relations live in real join tables (`course_categories`, `chapters`, `post_tags`), not id arrays. `nextId()` reads from the `id_counter` table, since a module-level counter would reset on restart while the data would not.

`updateCourse()` writes through the `COURSE_COLUMNS` allowlist. Anything not in that map is silently dropped, so **adding a course field means adding it there too** or PATCH will accept the field and quietly ignore it.

### OpenAPI spec is hand-maintained

[src/app/api/docs/openapi.json](src/app/api/docs/openapi.json) is served verbatim by [src/app/api/docs/spec/route.ts](src/app/api/docs/spec/route.ts). **Nothing generates it.** Any endpoint change requires editing it by hand or the docs silently drift.

## Established contracts

New code should match these unless a spec explicitly changes them:

| Concern             | Shape                                                                                              |
| ------------------- | -------------------------------------------------------------------------------------------------- |
| Error body          | `{ "error": "..." }` — flat string, no code                                                        |
| Pagination envelope | `{ data, pagination: { page, limit, total, totalPages } }`                                         |
| Pagination limits   | `page` min 1, `limit` clamped 1..50, defaults 1 / 20                                               |
| Validation          | Zod `safeParse`, surfacing **first issue only** (`issues[0].message`)                              |
| OAuth errors        | RFC 6749 shape (`error` / `error_description`) — intentionally different from the flat shape above |
| Access token        | HS256, 15 min, issuer `dojo-api`, payload `{ sub, role, scopes, type }`                            |
| Refresh token       | Opaque `randomUUID()`, 30-day expiry, rotated on use                                               |
| Password policy     | min 8 chars, ≥1 uppercase, ≥1 digit                                                                |
| bcrypt cost         | 12 rounds                                                                                          |
| Slug collisions     | `slugify()`, then suffix `-${Date.now()}`                                                          |

Validation schemas belong in [src/lib/validations/](src/lib/validations/). Note that courses and categories currently validate inline rather than with Zod — Zod is the target pattern for new work.

## Test harness conventions

Tests are Playwright E2E specs in [tests/tests/](tests/tests/), configured by [playwright.config.ts](playwright.config.ts). They hit a real server (`webServer` runs `npm run dev` and reuses it if already up), so requests go through **both** auth layers — [src/proxy.ts](src/proxy.ts) and the route handler — unlike unit-testing a handler in isolation. Shared login helpers (`tokenRequest`, `loginPassword`, `loginClientCredentials`, `signExpiredAccessToken`) live in [tests/app/helpers/oauth.ts](tests/app/helpers/oauth.ts); reuse them instead of re-deriving tokens per spec.

Because specs share the one running dev server, they also share database state across the whole run — `fullyParallel: false` and `workers: 1` in the Playwright config exist to keep that state contention from producing flaky order-dependent failures.

**Since the store moved to SQLite, that sharing now outlives the run.** Records a spec creates stay in `data/dojo.db` and are still there on the next `npm run test:e2e`. So the existing rule is now load-bearing rather than merely advisable: never assume a pristine store, never assert on absolute course/category/post counts, and create records with unique identifiers before asserting on them. To reset, `rm -rf data/`. If a spec genuinely needs isolation, point `webServer.env.DATABASE_PATH` at a throwaway file instead of sharing the dev database.

Note: [docs/backlog/epics/_conventions.md](docs/backlog/epics/_conventions.md) still describes an earlier, unimplemented plan to unit-test by importing route handlers directly (Jest, `tests/**/*.test.ts`, dynamic params passed as `Promise.resolve({...})`). That never landed — Playwright E2E is the harness actually in place. Treat the Playwright approach above as current truth; the conventions doc's testing section is aspirational history, not a working alternative.

## Seed data and credentials

| Role  | Email            | Password    |
| ----- | ---------------- | ----------- |
| ADMIN | `admin@dojo.api` | `Password1` |
| USER  | `user@dojo.api`  | `Password1` |

OAuth client for `client_credentials`: `client_test_app` / `test-secret-do-not-use-in-production`.

Useful seeded ids: `course_ts` (published, 5 chapters, 4 published), `course_nextjs` (published, 3 chapters), `course_draft` (unpublished), `cat_web`/`cat_mobile`/`cat_devops`/`cat_data`, `tag_ts`/`tag_next`/`tag_tutorial`, `post_ts_intro`.

Note that `courses`/`posts` filter by `isPublished` for non-admins, so an ADMIN token sees strictly more than an anonymous caller — worth accounting for in assertions.

## Planned work

[docs/backlog/](docs/backlog/) holds a 10-epic, 43-story backlog. **[docs/backlog/epics/\_conventions.md](docs/backlog/epics/_conventions.md) is the entry point** — it carries the shared auth matrix, the cross-epic decisions already resolved, and the per-epic specs detailed enough to generate implementation and tests from. `dojo-api-backlog.csv` is the source of truth; the `.md` and `.confluence.xhtml` renderings are generated from it.

Definition of done for backlog stories includes updating `openapi.json` and updating this file if a new architectural pattern is introduced.

### Known live bug

`GET /api/courses?page=abc` returns 200 with `{"page": null, "limit": null, "totalPages": null}` and an empty `data` array. `parseInt('abc')` is `NaN`, `Math.max(1, NaN)` is `NaN`, so the clamp does not clamp; `JSON.stringify` renders `NaN` as `null` and `slice(NaN, NaN)` yields `[]`, so a bad request looks like "no results". Same for `?limit=abc`. Scheduled for fix under DOJO-37.
