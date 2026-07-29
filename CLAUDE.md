# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A trimmed-down teaching version of a larger `dojo.api` project, used to show students REST API
structure with Next.js App Router. It implements a real OAuth2 + JWT + bcrypt auth flow on top of
a SQLite-backed data layer (courses, categories, posts) — roughly 1/4 of the endpoints of the full
version (chapters/attachments/purchases/promo-codes/progress/tags/youtube-videos/upload/admin/
oauth-clients management were all stripped along with Prisma/MariaDB).

## Commands

```bash
npm run dev      # next dev --turbopack, http://localhost:3000
npm run build    # next build
npm run start    # next start (production)
npm run lint     # eslint
npm run test     # playwright test (runs the whole tests/ suite)
```

Run a single test file or test: `npx playwright test tests/courses/list.spec.ts`,
`npx playwright test -g "filters by category slug"`.

API docs (Scalar UI) are served at `/api/docs` once the dev server is running.

### Dev server quirks (Next 16 / Turbopack)

- The Turbopack dev server is a **project-wide singleton**: a second `next dev` in this directory
  refuses to start even when targeting a different port. `playwright.config.ts` accounts for this
  by pointing `webServer` at the default port 3000 with `reuseExistingServer: true` rather than
  spawning an isolated instance — don't "fix" this by giving Playwright its own port.
- `npm run dev` has been observed to silently strip `transpilePackages: ['jose']` from
  `next.config.ts` on a first run. That line exists because `jose` ships pure ESM and needs
  transpiling for `next/jest`/Jest to load it — if a test runner ever needs it, check `git diff
  next.config.ts` after running dev and restore the line if it's gone.

## Architecture

**Auth model**: OAuth2-style token endpoint (`/api/oauth/token`) supporting `password`,
`client_credentials`, and `refresh_token` grants, issuing short-lived (15m) JWT access tokens
(`src/lib/jwt.ts`, HS256 via `jose`, signed with `JWT_SECRET`) plus rotating opaque refresh tokens
stored in SQLite. Route handlers authorize via `requireAuth`/`requireAdmin`/`getAuthUser`
(`src/lib/auth.ts`), which verify the bearer token and throw `AuthError` on failure — always
caught and turned into a JSON response via `errorResponse()` (`src/lib/errors.ts`).

**Two-layer auth gate**: `src/proxy.ts` (Next middleware, matches `/api/:path*`) does a cheap
pre-check — public routes (`/api/auth/*`, `/api/oauth/token`, `/api/docs`, and GET on
courses/categories/posts) pass through; everything else requires *some* `Authorization: Bearer`
header to even reach the route handler. The route handler then does the real verification and
role check via `requireAuth`/`requireAdmin`. Don't assume the middleware alone protects a route —
both layers matter, and role checks only happen in the handler.

**Data layer**: `src/lib/sqlite.ts` opens a single `better-sqlite3` connection to one file
(`DATABASE_PATH`, default `data/dojo.db`), creates the schema if missing, and seeds it only when
the `users` table is empty — restarting the dev server no longer wipes data (this replaced an
older in-memory mock store; some comments/docs still reference that history). The connection is
cached on `globalThis` so Next's hot-reload in dev doesn't leak connections. `data/` is one file on
disk deliberately, so an external tool (e.g. a database MCP server) can point at the same file the
API writes to.

`src/lib/db.ts` is the only module allowed to touch `db` from `sqlite.ts` — route handlers must go
through its exported functions, never query SQLite directly. Its helper shapes deliberately mirror
Prisma call shapes from the original full project (`toListItem` ≈ `findMany` with includes,
`toDetail` ≈ `findUnique` with includes, `toScalar` ≈ a bare `create()`/`update()`), and row→domain
mapping functions (`toUser`, `toChapter`, etc.) convert SQLite's `0/1`/ISO-string columns into
proper booleans/`Date`s. Writes go through an explicit column allowlist (e.g. `COURSE_COLUMNS` in
`updateCourse`) rather than blindly spreading the request body into a `SET` clause — preserve that
pattern when adding new mutable fields. Multi-statement writes (e.g. course category links, post
tag links) use `db.transaction(...)`.

**Route structure**: `src/app/api/<resource>/route.ts` for collection endpoints, `[id]/route.ts`
for item endpoints, following the Next App Router convention (`params` is a `Promise` — always
`await params`). Handlers are intentionally thin: parse/validate input (via Zod schemas in
`src/lib/validations/` where present, or ad hoc checks for simpler cases), call one `db.ts`
function, shape the `NextResponse.json(...)`.

**Known intentional quirk**: `listCourses` in `src/lib/db.ts` returns an empty page (not a 500)
when `page`/`limit` query params fail to parse to a finite number — this preserves a documented
buggy response shape from the original API rather than "fixing" it. Don't silently change this
behavior without checking whether it's covered by a test or the OpenAPI spec at
`src/app/api/docs/openapi.json`.

**Seed data**: `src/lib/sqlite.ts`'s `seed()` creates two users (`admin@dojo.api` / `user@dojo.api`,
both password `Password1`), one OAuth client (`client_test_app` /
`test-secret-do-not-use-in-production`), categories, two published courses + one unpublished draft,
and one published post. Tests in `tests/` assert against this exact seed data (slugs, counts,
prices) — see `tests/helpers/oauth.ts` for token-fetching helpers and `tests/courses/list.spec.ts`
for the pattern. Changing seed data will break existing tests unless they're updated too.

## Testing

Playwright (`@playwright/test`) drives real HTTP requests against the dev server — there's no
mocking of the DB or auth layer in tests. `tests/helpers/oauth.ts` provides `passwordGrant`,
`clientCredentialsGrant`, `refreshTokenGrant`, and `getUserAccessToken`/`getClientAccessToken` for
acquiring tokens in test setup. Structure new spec files under `tests/<resource>/*.spec.ts`
matching the existing `courses`/`oauth` layout.
