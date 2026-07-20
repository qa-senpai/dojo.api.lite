# Shared conventions

Read once, applies to all ten epic specs. Each epic file lists only what is specific to it.

## Current code contracts (as implemented today)

These are facts about the existing build, not proposals. New endpoints must match them unless the epic explicitly changes them.

| Concern | Current shape | Source |
| --- | --- | --- |
| Error body | `{ "error": "Unauthorized" }` — flat string, no code | `src/lib/errors.ts` |
| Auth failure | `AuthError('Unauthorized', 401)` / `AuthError('Forbidden', 403)` | `src/lib/auth.ts` |
| Pagination envelope | `{ data, pagination: { page, limit, total, totalPages } }` | `src/app/api/courses/route.ts` |
| Pagination limits | `page` min 1, `limit` clamped to 1..50, defaults 1 / 20 | same |
| Validation | Zod `safeParse`, returns **first issue only**: `issues[0].message` | `src/app/api/auth/register/route.ts` |
| Access token | HS256, 15 min, issuer `dojo-api`, payload `{ sub, role, scopes, type }` | `src/lib/jwt.ts` |
| Refresh token | opaque `randomUUID()`, stored in `refreshTokens[]` | `src/lib/jwt.ts`, `mock-db.ts` |
| Password policy | min 8 chars, ≥1 uppercase, ≥1 digit | `src/lib/validations/auth.ts` |
| bcrypt cost | 12 rounds | `src/lib/password.ts` |
| Slug generation | `slugify()`; on collision suffix `-${Date.now()}` | `src/lib/utils.ts` |

> **EPIC-10 changes the error body and pagination envelope.** Until DOJO-38 lands, new endpoints emit the flat `{ error: string }` shape. Epics below specify error *codes* for the target state; treat the code as the message string until the migration.

## The two auth layers

1. `src/proxy.ts` — presence check only. Matches `/api/:path*`. Returns 401 if no `Bearer` header on a non-public path. **It does not verify the token.**
2. Route handler — `requireAuth()` / `requireAdmin()` from `src/lib/auth.ts`, wrapped in `try/catch` piping through `errorResponse()`.

**Every epic that adds a route must state whether `proxy.ts` needs an allowlist change.** The current public-GET matcher is:

```ts
pathname === '/api/courses' ||
pathname.match(/^\/api\/courses\/[^/]+$/) ||   // single segment only
pathname === '/api/categories' ||
pathname === '/api/posts'
```

Note the regex is **single-segment**: `/api/courses/{id}/chapters` and `/api/courses/slug/{slug}` do **not** match and will 401 anonymously unless the matcher is widened.

## Standard authorization matrix

Every protected endpoint must be tested against all five rows.

| # | Caller | Expected |
| --- | --- | --- |
| 1 | No `Authorization` header | 401 (from proxy in e2e, from `requireAuth` in unit tests) |
| 2 | Malformed header (`Bearer`, `Basic x`, empty) | 401 |
| 3 | Valid USER token, ADMIN-only route | 403 |
| 4 | Expired / tampered token | 401 |
| 5 | Valid token with correct role | 2xx |

## Test harness

Per `CLAUDE.md`: tests call route handlers directly with native `Request`/`Response`. Jest, `testEnvironment: node`, files in `tests/**/*.test.ts`.

```ts
import { POST as handler } from '@/app/api/courses/route';

function jsonRequest(url: string, body: unknown, token?: string) {
  return new Request(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
}
```

For dynamic routes the second argument is a **promise**:

```ts
await handler(req, { params: Promise.resolve({ courseId: 'course_ts' }) });
```

### Two gotchas that will bite generated tests

1. **`mock-db.ts` state is module-level and mutable.** Jest gives each *test file* a fresh module registry, but tests *within* one file share state. A test that creates a course changes the data every later test in that file sees. Either write order-independent assertions, or add a `resetDb()` export and call it in `beforeEach`. **Prefer adding `resetDb()`** — it is a prerequisite for most epics below.
2. **`proxy.ts` never runs in these tests.** Calling a handler directly bypasses the middleware, so the "no token → 401" case is exercised by `requireAuth`, not the proxy. Proxy behaviour needs either a separate unit test importing `proxy()` directly, or a Playwright run against a live server (`playwright.config.ts` exists).

## Test credentials

| Role | Email | Password |
| --- | --- | --- |
| ADMIN | `admin@dojo.api` | `Password1` |
| USER | `user@dojo.api` | `Password1` |

OAuth client: `client_test_app` / `test-secret-do-not-use-in-production`.

Seeded ids worth knowing: `course_ts` (published, 5 chapters, 4 published), `course_nextjs` (published, 3 chapters), `course_draft` (unpublished, 0 chapters), `cat_web`/`cat_mobile`/`cat_devops`/`cat_data`, `tag_ts`/`tag_next`/`tag_tutorial`, `post_ts_intro`.

## Definition of done (all stories)

- Route handler implemented with `requireAuth`/`requireAdmin` where specified — never relying on the proxy alone.
- Zod schema in `src/lib/validations/`.
- mock-db helper functions added (handlers never touch the arrays directly).
- Jest tests covering the auth matrix + the epic's listed scenarios.
- `src/app/api/docs/openapi.json` updated — nothing generates it automatically.
- `CLAUDE.md` updated if a new architectural pattern is introduced.
