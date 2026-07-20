# EPIC-8 — Auth Hardening & OAuth Client Management

> Prerequisite reading: [`_conventions.md`](_conventions.md)

**Priority:** Highest · **Stories:** 7 · **Points:** 33 · **Labels:** `security`, `auth`, `oauth`

## Goal

As a security owner I want the auth surface hardened so that the API resists credential attacks and token abuse.

## Current state — read this before writing anything

`src/app/api/oauth/token/route.ts` is more complete than a "lite" build suggests. Several things this epic is often assumed to add **already exist**:

| Already implemented | Where |
| --- | --- |
| Refresh token **rotation** (delete old, issue new) | `token/route.ts`, refresh branch |
| Refresh token 30-day expiry, expired token deleted on use | `REFRESH_TOKEN_EXPIRY_DAYS` |
| `isActive` rejection on `password` grant | password branch |
| `isActive` rejection on `refresh_token` grant | refresh branch |
| Client `isActive` and grant-type check | client_credentials branch |
| Scope narrowing to the client's allowed set | `parseScopes` + client branch |
| bcrypt at cost 12 for both passwords and client secrets | `password.ts`, token route |
| Generic "Invalid email or password" (no user enumeration) | password branch |

What is genuinely missing: **revocation**, **reuse detection**, **rate limiting**, **password reset**, **email verification**, **scope enforcement at the route level**, and **runtime client management**.

Two existing quirks that constrain the work:

1. **The token endpoint uses OAuth-style errors** — `{ error: 'invalid_grant', error_description: '...' }` — while every other route uses `{ error: 'Some message' }`. This is correct per RFC 6749 and **must not be normalised** by EPIC-10 / DOJO-38. Call it out in that epic's exclusions.
2. **`parseScopes` grants `['read','write','admin']` to ADMIN and `['read','write']` to USER by default.** Scopes are in every token already; nothing reads them. DOJO-32 turns existing data into an enforced control, which risks breaking every current caller if defaults change — so defaults must stay exactly as they are.

## Data model changes

```ts
// MockUser gains:
isEmailVerified: boolean;          // seeded users: true

// MockRefreshToken gains:
familyId: string;                  // stable across rotations of one login session
createdAt: Date;

export interface MockConsumedToken {   // reuse detection
  id: string;
  token: string;                       // the raw UUID that was already spent
  familyId: string;
  userId: string | null;
  consumedAt: Date;
}

export interface MockOneTimeToken {    // password reset + email verification
  id: string;
  token: string;
  userId: string;
  purpose: 'password_reset' | 'email_verification';
  expiresAt: Date;
  usedAt: Date | null;
}

export interface MockRateLimitEntry {
  key: string;                       // `${ip}:${email}` or `${ip}`
  attempts: number;
  windowStart: Date;
}

export const consumedTokens: MockConsumedToken[] = [];
export const oneTimeTokens: MockOneTimeToken[] = [];
export const rateLimits: MockRateLimitEntry[] = [];
```

### New mock-db helpers

```ts
export function revokeTokenFamily(familyId: string): number;
export function findConsumedToken(token: string): MockConsumedToken | undefined;
export function consumeToken(rt: MockRefreshToken): void;
export function createOneTimeToken(userId: string, purpose: MockOneTimeToken['purpose'], ttlMs: number): MockOneTimeToken;
export function findOneTimeToken(token: string, purpose: MockOneTimeToken['purpose']): MockOneTimeToken | undefined;
export function markOneTimeTokenUsed(id: string): void;
export function hitRateLimit(key: string, max: number, windowMs: number): { allowed: boolean; remaining: number; retryAfter: number };
export function resetRateLimit(key: string): void;
export function createOAuthClient(data: { name: string; grants: string[]; scopes: string[] }): { client: MockOAuthClient; plaintextSecret: string };
export function rotateClientSecret(id: string): { plaintextSecret: string } | undefined;
```

## Proxy changes — required

New public paths: `POST /api/oauth/revoke` must be reachable without a Bearer token (a client revoking a token may not hold a valid access token). `/api/auth/*` is already fully public, which covers logout, forgot-password, reset-password, verify-email and resend-verification.

```ts
pathname === '/api/oauth/token' ||
pathname === '/api/oauth/revoke' ||    // NEW
```

`/api/oauth/clients/**` must stay protected — do **not** widen the match to `/api/oauth/*`.

## Endpoint contracts

### `POST /api/auth/logout` — public path, token in body

Body `{ refresh_token: string }`. Always **204**, even for an unknown token — a 404 would let an attacker probe which tokens exist.

### `POST /api/oauth/revoke` — RFC 7009

Body `{ token: string, token_type_hint?: 'refresh_token' | 'access_token' }`. Always **200 with an empty body**, per spec, regardless of whether the token existed.

Access tokens are stateless JWTs and **cannot be revoked** — the endpoint accepts the hint and no-ops. This must be documented in OpenAPI rather than silently ignored; a caller assuming their access token died is a real security misunderstanding.

### `POST /api/auth/forgot-password`

Body `{ email }`. Always **202**, regardless of whether the email exists. TTL 30 minutes, single-use.

**Test-only behaviour:** with no mail transport in this build, the reset token is returned in the response body when `NODE_ENV !== 'production'`. In production the field is omitted. This is a deliberate, documented backdoor for the teaching build and must be guarded by the env check plus a test asserting the field is absent when `NODE_ENV === 'production'`.

### `POST /api/auth/reset-password`

Body `{ token, newPassword }`. On success: sets the hash, marks the token used, **revokes every refresh token for that user**, returns 204.

| Case | Status | Code |
| --- | --- | --- |
| Valid | 204 | — |
| Expired token | 400 | `INVALID_RESET_TOKEN` |
| Already used token | 400 | `INVALID_RESET_TOKEN` |
| Unknown token | 400 | `INVALID_RESET_TOKEN` |
| `newPassword` fails policy | 400 | `VALIDATION_ERROR` |

Expired, used and unknown all return the **same** code deliberately — distinguishing them leaks token state.

### `POST /api/auth/verify-email` / `POST /api/auth/resend-verification`

Registration sets `isEmailVerified: false` and issues a 24-hour token. Verified users can log in normally but receive **403 `EMAIL_NOT_VERIFIED` on purchase endpoints** (EPIC-2). Resend is rate limited to 3/hour per address; exceeding → 429. Verifying an already-verified token → 409 `ALREADY_VERIFIED`.

Seeded users are `isEmailVerified: true` so every existing test keeps passing.

### `POST /api/oauth/token` — rate limited

Max **10 failed attempts per `${ip}:${email}` per 15 minutes**, then 429 with `Retry-After` and `X-RateLimit-Remaining` headers.

Keying on IP **plus** username, not IP alone: a shared corporate NAT would otherwise let one attacker lock out every colleague. A successful auth resets that key's counter. Only *failed* attempts count.

State lives in `rateLimits[]` and resets on restart — documented, not hidden.

### `POST /api/oauth/token` — reuse detection

Rotation already deletes the old token. Add: on rotation, write the spent token to `consumedTokens[]` with its `familyId`. On presentation of a token found in `consumedTokens[]` → **400 `invalid_grant`** *and* revoke the entire family via `revokeTokenFamily`.

The threat model: an attacker steals a refresh token and uses it. The legitimate user's next rotation presents a now-consumed token, which trips detection and kills both sessions. Killing the family is the point — a partial revoke leaves the attacker holding a live token.

`familyId` is generated at `password`-grant login and copied unchanged through every rotation.

### Scope enforcement — `requireScope`

```ts
export async function requireScope(req: Request, scope: string): Promise<TokenPayload> {
  const user = await requireAuth(req);
  if (!user.scopes.includes(scope)) {
    throw new AuthError(`INSUFFICIENT_SCOPE:${scope}`, 403);
  }
  return user;
}
```

Response carries `WWW-Authenticate: Bearer error="insufficient_scope", scope="write"` per RFC 6750.

Rollout rule: **existing default scopes must not change.** USER keeps `['read','write']`, ADMIN keeps `['read','write','admin']`. Since every current token already carries `write`, applying `requireScope(req,'write')` to existing write routes is a no-op for real callers and only bites narrowed tokens (`?scope=read`). A test must confirm a default USER token still passes every write route.

`invalid_scope`: requesting a scope the client does not have currently **filters silently** (`requestedScopes.filter(...)`). Change to reject with 400 `invalid_scope` per RFC 6749 §4.4.2 — a client asking for `admin` should be told no, not handed a quietly weaker token.

### `/api/oauth/clients` — ADMIN

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/oauth/clients` | returns `client_secret` **once**, stores only the bcrypt hash |
| GET | `/api/oauth/clients` | never returns secrets, hashed or otherwise |
| PATCH | `/api/oauth/clients/{id}` | `name`, `scopes`, `grants`, `isActive` |
| POST | `/api/oauth/clients/{id}/rotate-secret` | new secret, old one dead immediately |

Deactivating a client makes its `client_credentials` grant return 401 `invalid_client` (already implemented in the token route — only the mutation is new).

## Stories

### DOJO-27 — Logout and token revocation (3 pts, Highest)

- `POST /api/auth/logout` deletes the refresh token and returns 204.
- An unknown or already-deleted token also returns 204 — no existence leak.
- `POST /api/oauth/revoke` implements RFC 7009, accepts `token` and optional `token_type_hint`, always returns 200 with an empty body.
- After revocation a `refresh_token` grant with that token returns 401 `invalid_grant`.
- Access tokens remain valid until expiry; documented explicitly in OpenAPI.
- `/api/oauth/revoke` is added to the proxy public list; `/api/oauth/clients` is not.

### DOJO-28 — Password reset flow (5 pts, High)

- `POST /api/auth/forgot-password` always returns 202, existing email or not.
- A single-use token is generated with a 30-minute expiry.
- `POST /api/auth/reset-password` sets the new hash, consumes the token, revokes all refresh tokens, returns 204.
- Expired, reused and unknown tokens all return 400 `INVALID_RESET_TOKEN` — indistinguishable.
- `newPassword` reuses the registration policy.
- The token appears in the response body only when `NODE_ENV !== 'production'`.
- After reset, the old password fails and the new one works.

### DOJO-29 — Email verification (5 pts, Medium)

- Registration creates the user with `isEmailVerified: false` and issues a 24-hour token.
- `POST /api/auth/verify-email` flips the flag and returns 200.
- An unverified user can obtain a token but gets 403 `EMAIL_NOT_VERIFIED` on purchase endpoints.
- `POST /api/auth/resend-verification` is rate limited to 3/hour per address; the 4th returns 429.
- An already-verified token returns 409 `ALREADY_VERIFIED`.
- Seeded users are `isEmailVerified: true` — every pre-existing test still passes.

### DOJO-30 — Rate limit the token endpoint (5 pts, Highest)

- At most 10 **failed** attempts per `${ip}:${email}` per 15 minutes, then 429.
- The 429 carries `Retry-After` and `X-RateLimit-Remaining`.
- A successful authentication resets that key's counter.
- Keyed on IP **plus** username so one attacker cannot lock out a shared IP.
- Successful attempts do not consume budget.
- State resets on restart; documented in `CLAUDE.md`.
- The client IP is read from `x-forwarded-for`, falling back to a constant in tests.

### DOJO-31 — Refresh token rotation with reuse detection (5 pts, Highest)

- Rotation writes the spent token to `consumedTokens[]` with its `familyId`.
- Presenting a consumed token returns 401 `invalid_grant` **and** revokes the whole family.
- After detection, the *legitimate* user's current token is also dead — assert this explicitly, it is the intended cost.
- `familyId` is created at login and preserved across every rotation.
- 30-day expiry keeps working unchanged (existing behaviour, add a regression test).
- A rotate-then-replay test covers the full scenario end to end.

### DOJO-32 — Enforce OAuth scopes (5 pts, High)

- `requireScope` rejects tokens lacking the scope with 403 `INSUFFICIENT_SCOPE`.
- All write endpoints require `write`; read endpoints require `read`.
- `WWW-Authenticate` names the missing scope per RFC 6750.
- A `client_credentials` request for a scope the client lacks returns 400 `invalid_scope` instead of silently narrowing.
- **Default scopes are unchanged** — a default USER token passes every write route it passed before.
- A token obtained with `?scope=read` is rejected on write routes.

### DOJO-33 — Manage OAuth clients (5 pts, Medium)

- `POST /api/oauth/clients` returns the plaintext secret exactly once; only the bcrypt hash is stored.
- `GET /api/oauth/clients` never returns secrets in any form.
- `rotate-secret` issues a new secret and invalidates the old immediately.
- Deactivating a client makes `client_credentials` return 401 `invalid_client`.
- `grants` accepts only `client_credentials` and `refresh_token`; anything else → 400.
- All endpoints require ADMIN.

## Test plan

`tests/auth-hardening.test.ts` — `resetDb()` in `beforeEach`.

**Revocation**
1. Login → logout with the refresh token → 204; reuse → 401.
2. Logout with a garbage token → 204.
3. `/oauth/revoke` with a valid token → 200 empty; the token then fails.
4. `/oauth/revoke` with garbage → 200.
5. Access token still works right after revoke (documented behaviour).

**Reuse detection**
6. Login → rotate once (`rt1` → `rt2`) → present `rt1` again → 401 `invalid_grant`.
7. After 6, `rt2` is **also** dead → 401.
8. Two independent logins produce different `familyId`s; tripping one does not kill the other.
9. Expired refresh token → 401 (regression on existing behaviour).

**Rate limiting**
10. 10 failed logins for the same email → 11th returns 429 with `Retry-After`.
11. A different email from the same IP is unaffected at attempt 11.
12. 5 failures then a success then 5 more failures → no 429 (counter reset).
13. `X-RateLimit-Remaining` decrements across attempts.

**Password reset**
14. Forgot for `user@dojo.api` → 202 with a token (non-production).
15. Forgot for `nobody@nowhere.io` → 202 with no token, same shape and timing.
16. Reset with the token → 204; old password 401, new password 200.
17. Reuse the same token → 400 `INVALID_RESET_TOKEN`.
18. Expired token (inject `expiresAt` in the past) → 400, same code.
19. Unknown token → 400, same code.
20. Weak `newPassword` → 400.
21. All refresh tokens for the user are gone after reset.
22. `NODE_ENV=production` → response has no token field.

**Email verification**
23. Register → `isEmailVerified: false`; verify → 200, flag true.
24. Unverified user purchases → 403 `EMAIL_NOT_VERIFIED`.
25. Unverified user obtains a token normally → 200.
26. Verify twice → 409 `ALREADY_VERIFIED`.
27. Resend 4× in an hour → 4th is 429.
28. Seeded users are already verified — existing purchase tests unaffected.

**Scopes**
29. Default USER token → every write route still passes (regression guard).
30. Token from `?scope=read` → 403 `INSUFFICIENT_SCOPE` on POST `/api/courses`.
31. The 403 carries `WWW-Authenticate` naming `write`.
32. `client_credentials` requesting `admin` → 400 `invalid_scope`.
33. ADMIN default scopes still `['read','write','admin']`.

**Client management**
34. ADMIN creates a client → 201 with plaintext secret; the secret authenticates.
35. `GET /api/oauth/clients` → no `clientSecret`, no `$2b$` anywhere in the body.
36. Rotate → new secret works, old returns 401.
37. Deactivate → `client_credentials` returns 401 `invalid_client`.
38. `grants: ['password']` → 400.
39. USER on every client endpoint → 403.

## OpenAPI checklist

Add `/auth/logout`, `/auth/forgot-password`, `/auth/reset-password`, `/auth/verify-email`, `/auth/resend-verification`, `/oauth/revoke`, `/oauth/clients` (GET, POST), `/oauth/clients/{id}` (PATCH), `/oauth/clients/{id}/rotate-secret` (POST). Document the 429 response with its headers on `/oauth/token`, the `insufficient_scope` 403 shape, and an explicit note that access tokens are not revocable. Keep the token endpoint's OAuth error schema separate from the app-wide error schema.

## Dependencies

None inbound. `EMAIL_NOT_VERIFIED` on checkout depends on **EPIC-2**. DOJO-32 touches every write route, so schedule it after the epics that add those routes, or accept a second pass.
