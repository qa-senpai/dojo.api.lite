# EPIC-10 — Platform Quality & Observability

> Prerequisite reading: [`_conventions.md`](_conventions.md)

**Priority:** High · **Stories:** 7 · **Points:** 28 · **Labels:** `platform`, `quality`, `contract`

## Goal

As an engineer I want consistent API contracts and operational visibility so that the service is testable and supportable.

## Current state — the inconsistencies this epic resolves

Four different response shapes exist today for the same conceptual thing:

| Endpoint | Shape |
| --- | --- |
| `GET /api/courses` | `{ data, pagination: { page, limit, total, totalPages } }` |
| `GET /api/posts` | bare array |
| `GET /api/categories` | bare array |
| `GET /api/oauth/userinfo` | bare object |

And two error shapes:

| Source | Shape |
| --- | --- |
| Everything except the token route | `{ error: "Unauthorized" }` — human string, no code |
| `POST /api/oauth/token` | `{ error: "invalid_grant", error_description: "..." }` — OAuth style |

**The OAuth error shape must not be normalised.** RFC 6749 §5.2 mandates it, and clients written against the spec depend on it. DOJO-38 explicitly excludes `/api/oauth/token` and `/api/oauth/revoke`.

Other facts:

- `limit` on `/api/courses` is silently clamped to 50 via `Math.min(50, Math.max(1, parseInt(...)))`. **The clamp does not survive non-numeric input.** `parseInt('abc')` is `NaN` and `Math.max(1, NaN)` is `NaN`, so `?page=abc` returns:

  ```jsonc
  { "data": [], "pagination": { "page": null, "limit": null, "total": 3, "totalPages": null } }
  ```

  with status **200**. `JSON.stringify` converts `NaN` to `null`, and `slice(NaN, NaN)` returns `[]` — so a malformed request is indistinguishable from an empty result set. Verified against the current code. Live bug, fixed by DOJO-37.
- Same for `?limit=abc`.
- `errorResponse()` calls `console.error(error)` for non-`AuthError` throws — the only logging in the codebase.
- `openapi.json` is hand-maintained with nothing checking it against the routes.
- No health endpoint. No request ids. No audit trail.

## Cross-epic contract decisions

These bind every other epic. Where an earlier epic states something different, this document wins.

### 1. Pagination envelope — keep `pagination`, do not rename to `meta`

```jsonc
{ "data": [ ... ],
  "pagination": { "page": 1, "limit": 20, "total": 43,
                  "totalPages": 3, "hasNext": true, "hasPrev": false } }
```

The key stays `pagination` because `/api/courses` already ships it and renaming would break a working public contract for cosmetics. `hasNext` / `hasPrev` are additive.

### 2. `limit` — clamp or reject, decided once

**Reject with 400.** Silent clamping hides client bugs: a caller asking for 200 and receiving 50 has no way to know their pagination is wrong.

This changes `/api/courses` behaviour and is a **breaking change**, listed as such. EPIC-7 flagged this exact conflict; this is the resolution. Invalid `page`/`limit` (non-numeric, ≤0, above max) all return 400 `VALIDATION_ERROR`.

Max `limit` is **50**, matching the existing clamp — not 100.

### 3. Error envelope

```jsonc
{ "error": { "code": "COURSE_NOT_FOUND", "message": "Course not found",
             "details": [ { "path": "title", "message": "..." } ],
             "requestId": "3f2a..." } }
```

`details` appears only for validation failures. `requestId` is added by DOJO-40.

**This is a breaking change to every non-OAuth endpoint** — `error` goes from string to object. Ship DOJO-38 and DOJO-37 together in one release so clients absorb one break, not two.

### 4. Zod errors — report all issues, not the first

Current code does `validated.error.issues[0]?.message`. Map the full `issues` array into `details` so a client fixing a form sees every problem at once.

## Stories

### DOJO-37 — Uniform pagination envelope (5 pts, High)

> As an API consumer I want every list endpoint to look the same so that I can write one generic client.

- All list endpoints return `{ data, pagination: { page, limit, total, totalPages, hasNext, hasPrev } }`.
- `GET /api/posts` and `GET /api/categories` migrate from bare arrays — **breaking, documented**.
- `page` defaults to 1, `limit` to 20, max 50.
- Non-numeric, zero, negative, or over-max `page`/`limit` return 400 `VALIDATION_ERROR` — **replacing the current silent clamp**, and fixing the `NaN` leak.
- A page beyond the last returns 200 with `data: []`, not 404.
- `totalPages` is `Math.ceil(total / limit)`; an empty result set gives `totalPages: 0` and `hasNext: false`.
- One shared `parsePagination(searchParams)` helper is used by every list route.
- The OpenAPI spec defines a reusable `Pagination` schema referenced everywhere.

### DOJO-38 — Standardised error schema (5 pts, High)

> As an API consumer I want machine-readable errors so that I can branch on error codes instead of parsing strings.

- Every error returns `{ error: { code, message, details? } }` with a matching HTTP status.
- Zod failures produce `code: "VALIDATION_ERROR"` and a `details` array of every issue, not just the first.
- `AuthError` carries a code alongside its status: `UNAUTHORIZED` (401), `FORBIDDEN` (403), plus the new `ACCOUNT_DISABLED` and `INSUFFICIENT_SCOPE` from EPIC-7/8.
- Unhandled exceptions return 500 `INTERNAL_ERROR` with no stack trace, message, or type name in the body.
- **`/api/oauth/token` and `/api/oauth/revoke` keep the RFC 6749 shape** and are explicitly excluded — a test asserts they still return `{error, error_description}`.
- Every code used anywhere in the backlog appears in the OpenAPI spec.
- `errorResponse()` becomes the single exit path for errors; no route builds an error body inline.

### DOJO-39 — Health and readiness endpoint (2 pts, High)

> As an operator I want a health endpoint so that deployments and monitors can verify the service.

- `GET /api/health` returns 200 with `status`, `uptime`, `version`, `timestamp` and needs no auth.
- `proxy.ts` allowlists `/api/health`.
- Reports mock-store record counts (`users`, `courses`, `posts`, `purchases`) so a reset is observable in tests.
- `version` comes from `package.json`, not a hardcoded string.
- Responds in under 100 ms, asserted in the test.
- Never returns 5xx while the process is alive — it reports state, it does not judge it.

### DOJO-40 — Request correlation and structured logging (3 pts, Medium)

> As an engineer I want request ids in logs and responses so that I can trace a single call end to end.

- Every response carries `X-Request-Id`, echoing an inbound one when present, generating a UUID otherwise.
- Each request logs one JSON line: `method`, `path`, `status`, `durationMs`, `requestId`.
- Error responses include `requestId` inside the `error` object.
- **`Authorization` headers, passwords, tokens and client secrets are never logged** — asserted by a test that spies on `console.log` and greps the output for `Bearer`, `Password1` and `$2b$`.
- Log lines go to stdout as JSON; no logging dependency is added.
- An inbound `X-Request-Id` longer than 128 chars or containing control characters is replaced, not echoed (log-injection guard).

### DOJO-41 — Audit log for privileged actions (5 pts, Medium)

> As a compliance owner I want privileged actions recorded so that changes are attributable.

- These actions write an entry: role change, user deactivation, course delete, purchase refund, promo code create/deactivate, OAuth client create/rotate/deactivate.
- An entry holds `id`, `actorId`, `action`, `targetType`, `targetId`, `metadata`, `createdAt`.
- `GET /api/admin/audit-log` is ADMIN-only, paginated, filterable by `action` and `actorId`.
- Append-only — no update or delete endpoint exists, and `auditLog` is not exported as a mutable array.
- `metadata` never contains passwords, hashes or secrets — only before/after values of non-sensitive fields.
- Entries survive only for the process lifetime; documented in `CLAUDE.md`.
- A failed action (403, 409, 400) writes **no** entry — only completed mutations are audited.

### DOJO-42 — Idempotent purchase requests (5 pts, Low)

> As a client developer I want retry-safe writes so that a network retry does not double-charge a learner.

- `POST /api/courses/{courseId}/purchase` honours an `Idempotency-Key` header.
- Repeating the request with the same key and same body returns the **original 201 response** and creates nothing new.
- Reusing a key with a different body returns 409 `IDEMPOTENCY_KEY_REUSED`.
- Keys are scoped per user — two users may use the same key value without collision.
- Keys are retained 24 hours; expiry is a module constant.
- Requests without the header behave exactly as today.
- The replayed response is byte-identical to the original, including the `id`.

### DOJO-43 — Keep the OpenAPI spec in sync (3 pts, High)

> As a maintainer I want spec drift caught automatically so that the docs never lie.

- A test walks `src/app/api/**/route.ts`, derives each path and its exported methods, and asserts a matching entry exists in `openapi.json`.
- A path documented in the spec but absent from the code also fails.
- Next.js dynamic segments map to OpenAPI templates: `[courseId]` → `{courseId}`, `[...slug]` → documented as a catch-all.
- The failure message names the offending path and method — "missing POST /courses/{courseId}/chapters", not "spec mismatch".
- Runs as part of `npm test` and is documented in `CLAUDE.md`.
- Every endpoint added by this backlog is covered.
- The route walker ignores `/api/docs/**`, which serves the spec and is not part of it.

## Test plan

`tests/platform.test.ts`, plus `tests/openapi-sync.test.ts` for DOJO-43.

**Pagination**
1. `/api/courses?page=abc` → 400, **not** `NaN` in the body (regression on the live bug).
2. `?limit=abc` → 400.
3. `?limit=200` → 400 (was: clamped to 50).
4. `?limit=0`, `?page=0`, `?page=-1` → 400.
5. `?page=99` → 200, `data: []`, `hasNext: false`, `hasPrev: true`.
6. Empty result set → `totalPages: 0`, `hasNext: false`, `hasPrev: false`.
7. `/api/posts` and `/api/categories` return the envelope, not an array.
8. `hasNext`/`hasPrev` correct on first, middle and last page with `limit=1`.

**Errors**
9. Unauthenticated write → `{ error: { code: "UNAUTHORIZED", message } }`.
10. USER on an admin route → `code: "FORBIDDEN"`.
11. Invalid register body with 3 bad fields → `details` has 3 entries, not 1.
12. Forced throw → 500 `INTERNAL_ERROR`, body contains no stack, no `at `, no file path.
13. **Exclusion:** `/api/oauth/token` with a bad grant still returns `{error: "invalid_grant", error_description}` — flat, no `code` key.
14. Every 4xx/5xx across the suite has a `code` that is a `SCREAMING_SNAKE` string.

**Health**
15. `GET /api/health` anonymous → 200 with all four fields.
16. `version` matches `package.json`.
17. Responds in < 100 ms.
18. Record counts reflect a `resetDb()`.
19. Proxy test: `/api/health` is not blocked.

**Logging & correlation**
20. Response carries `X-Request-Id`; a supplied one is echoed.
21. A 200-char inbound id is replaced, not echoed.
22. An inbound id with `\n` is replaced (log injection).
23. Error body's `error.requestId` matches the header.
24. **Secret leak:** spy on `console.log`, run a login and an authenticated write, assert no output contains `Bearer `, `Password1`, `$2b$`, or a refresh token UUID.

**Audit**
25. ADMIN changes a role → one entry with correct `actorId` and `targetId`.
26. A **failed** role change (409 `CANNOT_MODIFY_SELF`) → no entry.
27. USER on `/api/admin/audit-log` → 403.
28. Filter by `action` and `actorId`.
29. No entry contains `$2b$` or a password field.

**Idempotency**
30. Same key + same body ×2 → one purchase, identical responses including `id`.
31. Same key + different body → 409.
32. Same key, two different users → both succeed.
33. No header → normal behaviour, 409 `ALREADY_PURCHASED` on the second call.

**Spec sync (`tests/openapi-sync.test.ts`)**
34. Every route file's exported methods exist in `openapi.json`.
35. A deliberately removed spec entry fails with a message naming the path and method.
36. A spec entry with no route file fails.
37. `/api/docs/**` is excluded from the walk.

## OpenAPI checklist

Add `/health` (GET) and `/admin/audit-log` (GET). Define reusable `Pagination`, `Error` and `ValidationError` schemas and reference them from **every** operation. Add the `Idempotency-Key` header parameter to the purchase operation. Document `X-Request-Id` as a response header globally. Mark the `/posts`, `/categories` and `/courses` pagination changes as breaking in their descriptions.

## Dependencies

DOJO-37 and DOJO-38 should ship together as one breaking release. DOJO-41 depends on **EPIC-7** (role changes) and **EPIC-2** (refunds) for anything to audit. DOJO-42 depends on **EPIC-2**. DOJO-43 should land **first** — it is the cheapest story here and it guards every other epic's spec updates from the moment it exists.
