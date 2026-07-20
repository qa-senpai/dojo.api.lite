# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project overview

Dojo API — Lite is a teaching-sized slice of a larger `dojo.api` project, used to show students the structure of a REST API. There is **no database** — all data lives in an in-memory mock store (`src/lib/mock-db.ts`) that resets on every server restart. Authorization (OAuth2 + JWT + bcrypt) is fully real: real password hashing, real JWT signing/verification, real refresh-token rotation.

It implements roughly 1/4 of the full app's endpoints: auth, courses, categories, posts. Everything else (chapters, attachments, purchases, promo-codes, progress, tags, youtube-videos, upload, admin/users, oauth/clients) was intentionally stripped along with Prisma/MariaDB.

## Commands

```bash
npm install
npm run dev          # start dev server (Next.js + Turbopack) on :3000
npm run build         # production build
npm run start         # run production build
npm run lint          # eslint
npm test              # jest — API tests call route handlers directly with native Request/Response
```

Run a single test file/case:

```bash
npx jest tests/authorization.test.ts
npx jest -t "authorization flow"
```

`.env` already contains a generated `JWT_SECRET` for local dev. For a production build, set a real one (32+ chars) via `.env` or environment variables.

API docs (Scalar UI) are served at `http://localhost:3000/api/docs` once the dev server is running.

### Test credentials (seeded in mock-db.ts)

| Role  | Email          | Password  |
| ----- | -------------- | --------- |
| ADMIN | admin@dojo.api | Password1 |
| USER  | user@dojo.api  | Password1 |

OAuth client for `client_credentials` grant: `client_test_app` / `test-secret-do-not-use-in-production`.

## Architecture

**Next.js App Router**, API-only (routes under `src/app/api/**/route.ts`). No traditional pages beyond the root layout.

### Request flow

1. **`src/proxy.ts`** (Next middleware, matches `/api/:path*`) does coarse-grained gatekeeping before a request reaches a route handler:
   - Always public: `/api/auth/*`, `POST /api/oauth/token`, `/api/docs/*`.
   - Public only for `GET`: `/api/courses`, `/api/courses/:id`, `/api/categories`, `/api/posts`.
   - Everything else requires a `Bearer` token to be _present_ (401 if missing) — it does not verify the token itself.
2. **Route handlers** do the real auth check via `src/lib/auth.ts`:
   - `getAuthUser(req)` — returns `TokenPayload | null`, used where auth is optional (e.g. `GET /api/courses` uses it to decide whether to include unpublished courses/chapters).
   - `requireAuth(req)` — throws `AuthError` (401) if no valid token.
   - `requireAdmin(req)` — throws `AuthError` (403) if the caller isn't `role: 'ADMIN'`.
   - Route handlers that call `requireAuth`/`requireAdmin` wrap the call in `try/catch` and pipe the caught error through `errorResponse()` (`src/lib/errors.ts`), which maps `AuthError` to its status code and anything else to a generic 500.

So there are two auth layers by design: `proxy.ts` is a cheap presence check, and `requireAuth`/`requireAdmin` in individual handlers do the real signature/role verification. When adding a new protected route, don't rely on the middleware alone — call `requireAuth`/`requireAdmin` in the handler.

### JWT / OAuth (`src/lib/jwt.ts`, `src/app/api/oauth/token/route.ts`)

- Access tokens are signed with `jose` (HS256, 15 min expiry, issuer `dojo-api`), carrying `{ sub, role, scopes, type: 'user' | 'client' }`.
- `POST /api/oauth/token` implements three grant types in one handler, validated via a Zod `discriminatedUnion` (`tokenRequestSchema` in `src/lib/validations/auth.ts`):
  - `password` — email/password login, issues access + refresh token.
  - `client_credentials` — for the seeded OAuth client, issues access token only.
  - `refresh_token` — rotates the refresh token (deletes old, issues new) and re-signs an access token.
- Refresh tokens are opaque UUIDs stored in-memory (`refreshTokens` array in `mock-db.ts`), not JWTs.

### Mock DB (`src/lib/mock-db.ts`)

Acts as the entire persistence layer: typed in-memory arrays (`users`, `oauthClients`, `refreshTokens`, `categories`, `courses`, `tags`, `posts`) plus query/mutation helper functions that route handlers call instead of a real ORM.

Notable pattern: courses have three different projection shapes, mirroring what different Prisma `include` clauses would have returned in the full app:

- `toListItem` — list view (categories + counts, no chapters) — mirrors `findMany({ include: { categories, _count } })`.
- `toDetail` — single-course view (categories + full chapters array) — mirrors `findUnique({ include: { categories, chapters } })`.
- `toScalar` — scalar fields only, no relations — mirrors a bare `create()`/`update()` with no `include`.

When adding fields to `MockCourse`, decide which of these three shapes should expose them.

### API docs

`src/app/api/docs/route.ts` serves the Scalar UI, backed by `src/app/api/docs/spec/route.ts` which returns `src/app/api/docs/openapi.json` as JSON. That OpenAPI spec is a **hand-trimmed subset** of the full app's spec — if you add/remove/change an endpoint, update `openapi.json` to match, since nothing generates it automatically.

### Path alias

`@/*` maps to `src/*` (see `tsconfig.json`).

### Testing

use native fetch and jest for test automation
