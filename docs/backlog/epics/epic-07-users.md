# EPIC-7 — User & Admin Management

> Prerequisite reading: [`_conventions.md`](_conventions.md)

**Priority:** High · **Stories:** 4 · **Points:** 14 · **Labels:** `admin`, `users`

## Goal

As an administrator I want to manage the user base so that I can grant roles, deactivate accounts and support users.

## Current state

- `users[]` is seeded with two accounts. `findUserByEmail` and `findUserById` exist.
- `POST /api/auth/register` appends to `users[]` and returns a projection that correctly omits `hashedPassword`.
- `GET /api/oauth/userinfo` returns the caller's own record — this is the only user-read endpoint that exists, and it already does the right projection.
- **`isActive` is already enforced at login.** `POST /api/oauth/token` rejects an inactive user on both the `password` grant and the `refresh_token` grant:
  ```ts
  if (!user.isActive) return ... 'Account is deactivated' ... 401
  ```
  But nothing can *set* `isActive: false`, and **`requireAuth` does not re-check it** — a user deactivated mid-session keeps working until their 15-minute access token expires.
- There is no list endpoint, no role mutation, no profile update, no password change.

## Target state

Admin list/filter/update over the user base, self-service profile and password management, and closure of the mid-session deactivation gap.

## Data model changes

`MockUser` is unchanged for this epic (EPIC-8 adds `isEmailVerified`).

### New mock-db helpers

```ts
export function listUsers(opts: {
  page: number; limit: number;
  search?: string | null;                 // email + name, case-insensitive
  role?: 'USER' | 'ADMIN' | null;
  isActive?: boolean | null;
}): { data: PublicUser[]; total: number };

export function updateUser(id: string, data: Partial<Pick<MockUser, 'role' | 'isActive' | 'name' | 'email'>>): PublicUser | undefined;
export function setUserPassword(id: string, hashedPassword: string): boolean;
export function revokeUserRefreshTokens(userId: string): number;   // returns count revoked
export function countAdmins(): number;
```

### The `PublicUser` projection

`hashedPassword` must never leave the process. Today each handler hand-picks fields, which is one forgotten spread away from a leak. Introduce **one** shared projection and route every user response through it:

```ts
export function toPublicUser(u: MockUser) {
  return {
    id: u.id, email: u.email, name: u.name, role: u.role,
    isActive: u.isActive, createdAt: u.createdAt, updatedAt: u.updatedAt,
  };
}
export type PublicUser = ReturnType<typeof toPublicUser>;
```

Refactor `register` and `userinfo` onto it as part of DOJO-23. A test asserts no user-bearing response anywhere contains a `hashedPassword` key.

## The mid-session deactivation gap

`requireAuth` verifies the JWT signature and nothing else. A deactivated user's unexpired token still passes. Close it in `src/lib/auth.ts`:

```ts
export async function requireAuth(req: Request): Promise<TokenPayload> {
  const user = await getAuthUser(req);
  if (!user) throw new AuthError('Unauthorized', 401);
  if (user.type === 'user') {
    const record = findUserById(user.sub);
    if (!record?.isActive) throw new AuthError('ACCOUNT_DISABLED', 401);
  }
  return user;
}
```

Two consequences worth stating explicitly:

- `src/lib/auth.ts` gains a dependency on `mock-db.ts`. Acceptable here (both are in-process); in the full app this would be a DB read on every request and would need caching.
- The check is skipped for `type: 'client'` tokens — clients have their own `isActive` on `MockOAuthClient`, handled in EPIC-8.

## Proxy changes

`/api/admin/**` and `/api/users/**` are not allowlisted, so a Bearer token is already required. **No proxy change needed.**

## Endpoint contracts

### `GET /api/admin/users` — ADMIN

Query: `page`, `limit` (max 50), `search`, `role`, `isActive`.

```jsonc
{ "data": [ { "id": "user_regular", "email": "user@dojo.api", "name": "Test User",
              "role": "USER", "isActive": true, "purchaseCount": 1,
              "createdAt": "...", "updatedAt": "..." } ],
  "pagination": { "page": 1, "limit": 20, "total": 2, "totalPages": 1 } }
```

| Case | Status | Code |
| --- | --- | --- |
| ADMIN | 200 | — |
| USER | 403 | `Forbidden` |
| Anonymous | 401 | `Unauthorized` |
| `limit=200` | 400 | `VALIDATION_ERROR` (see note) |
| `role=SUPERUSER` | 400 | `VALIDATION_ERROR` |

**Note on `limit`:** `GET /api/courses` currently *clamps* an oversized limit silently (`Math.min(50, ...)`). This endpoint **rejects** it with 400 instead. That inconsistency is deliberate but must be resolved one way or the other in EPIC-10 / DOJO-37 — flagged here so the two epics do not ship contradictory behaviour. Until then, follow the clamp for existing endpoints and reject for new ones.

`purchaseCount` is derived from `purchases[]` (EPIC-2); it is `0` until that epic lands.

### `PATCH /api/admin/users/{id}` — ADMIN

Body: `{ role?: 'USER' | 'ADMIN', isActive?: boolean }`.

| Case | Status | Code |
| --- | --- | --- |
| Valid | 200 | — |
| Target is the caller | 409 | `CANNOT_MODIFY_SELF` |
| Demoting the last ADMIN | 409 | `LAST_ADMIN` |
| Deactivating the last ADMIN | 409 | `LAST_ADMIN` |
| Body contains `email`/`name`/`password` | 400 | `FIELD_NOT_EDITABLE` |
| `{}` | 400 | `EMPTY_PATCH` |
| Unknown id | 404 | `USER_NOT_FOUND` |
| USER | 403 | `Forbidden` |

Two independent self-lockout guards. `CANNOT_MODIFY_SELF` stops an admin demoting themselves by accident; `LAST_ADMIN` stops the *system* losing all admins when one admin demotes another. With only two seeded users both fire easily, so both need their own test.

**Deactivating a user revokes their refresh tokens immediately** via `revokeUserRefreshTokens`, and their access token stops working at the next request thanks to the `requireAuth` change above.

### `GET /api/users/me` — `requireAuth`

Returns `toPublicUser` for `token.sub`. A `client_credentials` token returns 403 `USER_TOKEN_REQUIRED` — this differs from `GET /api/oauth/userinfo`, which returns a client-shaped payload for the same token. Both endpoints stay: `userinfo` is the OAuth-spec endpoint that must accept any token type, `/users/me` is the application endpoint that only makes sense for humans.

### `PATCH /api/users/me` — `requireAuth`

Body: `{ name?: string (2..100), email?: string }`.

| Case | Status | Code |
| --- | --- | --- |
| Valid | 200 | — |
| Body contains `role` or `isActive` | 400 | `FIELD_NOT_EDITABLE` |
| Email already registered to another user | 409 | `EMAIL_TAKEN` |
| Email equals the caller's current email | 200 | no-op, not 409 |
| Invalid email format | 400 | `VALIDATION_ERROR` |
| `{}` | 400 | `EMPTY_PATCH` |
| `client_credentials` token | 403 | `USER_TOKEN_REQUIRED` |

Privilege escalation via `PATCH /api/users/me {"role":"ADMIN"}` is the single most important negative test in this epic. It must be rejected by an explicit allowlist of editable fields, not by a denylist.

### `POST /api/users/me/password` — `requireAuth`

Body: `{ currentPassword: string, newPassword: string }`. Returns **204**.

| Case | Status | Code |
| --- | --- | --- |
| Valid | 204 | — |
| Wrong `currentPassword` | 401 | `INVALID_CREDENTIALS` |
| `newPassword` fails policy | 400 | `VALIDATION_ERROR` |
| `newPassword` equals `currentPassword` | 400 | `PASSWORD_UNCHANGED` |
| `client_credentials` token | 403 | `USER_TOKEN_REQUIRED` |

`newPassword` reuses the exact `registerSchema.shape.password` rule (min 8, ≥1 uppercase, ≥1 digit) — import it, do not restate it. Hash with the same `hashPassword()` at cost 12.

On success **all** the user's refresh tokens are revoked. The current access token remains valid until expiry; document this explicitly rather than pretending otherwise.

## Stories

### DOJO-23 — List and filter users (3 pts, High)

> As an administrator I want to browse the user base so that I can support and moderate accounts.

- `GET /api/admin/users` returns paginated users with **no `hashedPassword` key anywhere** in the response.
- Supports `search` over email and name (case-insensitive), `role` filter, `isActive` filter.
- Requires ADMIN; USER 403, anonymous 401.
- Each item includes `purchaseCount` and `createdAt`.
- Default `limit` 20, max 50; `limit=200` returns 400.
- Invalid `role` value returns 400.
- `register` and `userinfo` are refactored onto the shared `toPublicUser` projection.

### DOJO-24 — Update user role and status (5 pts, High)

> As an administrator I want to change a user's role or deactivate them so that access matches reality.

- `PATCH /api/admin/users/{id}` accepts `role` and `isActive` only.
- An admin modifying their own record returns 409 `CANNOT_MODIFY_SELF`.
- Demoting or deactivating the last remaining ADMIN returns 409 `LAST_ADMIN`.
- Deactivating a user removes all their rows from `refreshTokens[]` immediately.
- A deactivated user's still-unexpired access token is rejected by `requireAuth` with 401 `ACCOUNT_DISABLED`.
- A deactivated user cannot obtain a new token (already true; add a regression test).
- Passing `email`, `name` or `password` returns 400 `FIELD_NOT_EDITABLE`.
- Every change writes an audit entry (EPIC-10 / DOJO-41) — no-op until that lands.

### DOJO-25 — Own profile read and update (3 pts, High)

> As a user I want to view and edit my profile so that my name and email are current.

- `GET /api/users/me` returns `id`, `email`, `name`, `role`, `isActive`, `createdAt` for the token subject.
- `PATCH /api/users/me` allows `name` and `email` only.
- **Attempting to set `role` or `isActive` returns 400 `FIELD_NOT_EDITABLE` and does not modify the record** — verified by re-reading the user afterwards.
- Changing email to one already registered returns 409 `EMAIL_TAKEN`; setting it to the caller's current email is a 200 no-op.
- A `client_credentials` token returns 403 `USER_TOKEN_REQUIRED`.
- `GET /api/oauth/userinfo` keeps its current client-token behaviour unchanged.

### DOJO-26 — Change own password (3 pts, High)

> As a user I want to change my password so that I can rotate a compromised credential.

- `POST /api/users/me/password` requires `currentPassword` and `newPassword`.
- A wrong `currentPassword` returns 401 `INVALID_CREDENTIALS`.
- `newPassword` reuses the registration policy; violations return 400.
- `newPassword` identical to `currentPassword` returns 400 `PASSWORD_UNCHANGED`.
- On success all the user's refresh tokens are revoked and 204 is returned.
- The new password is hashed with bcrypt at cost 12 and the old hash no longer verifies.
- The user can immediately obtain a new token with the new password and cannot with the old one.

## Test plan

`tests/users.test.ts` — `resetDb()` in `beforeEach`.

**Listing**
1. ADMIN lists → 2 seeded users, envelope shape.
2. **Leak check:** `JSON.stringify(response)` contains no `hashedPassword` and no `$2b$`.
3. `?search=admin` → 1 result; `?role=USER` → 1; `?isActive=false` → 0.
4. `?limit=200` → 400; `?role=SUPERUSER` → 400.
5. USER → 403; anonymous → 401.

**Role & status**
6. ADMIN promotes `user_regular` to ADMIN → 200; re-read confirms.
7. ADMIN patches own record → 409 `CANNOT_MODIFY_SELF`.
8. With one admin, demoting the other admin (after promoting them in 6, then demoting the original) → 409 `LAST_ADMIN`.
9. ADMIN deactivates `user_regular` → 200; `refreshTokens` for that user is empty.
10. Deactivated user's existing access token on any `requireAuth` route → 401 `ACCOUNT_DISABLED`.
11. Deactivated user attempts `password` grant → 401 (regression on existing behaviour).
12. Deactivated user attempts `refresh_token` grant → 401 (regression).
13. Patch with `{email: "x@y.z"}` → 400 `FIELD_NOT_EDITABLE`.
14. Patch `{}` → 400; unknown id → 404.

**Self-service profile**
15. USER `GET /api/users/me` → own record.
16. USER patches `{name: "Renamed"}` → 200.
17. **Escalation:** USER patches `{role: "ADMIN"}` → 400, then re-read shows `role: "USER"` still.
18. **Escalation:** USER patches `{name: "x", role: "ADMIN"}` → 400, name also unchanged (reject whole body, no partial apply).
19. USER patches `{isActive: false}` → 400.
20. USER patches email to `admin@dojo.api` → 409 `EMAIL_TAKEN`.
21. USER patches email to own current email → 200.
22. `client_credentials` token on `/users/me` → 403; on `/oauth/userinfo` → 200 client payload.

**Password change**
23. USER changes password correctly → 204.
24. Old password on `password` grant → 401; new password → 200.
25. Wrong `currentPassword` → 401 `INVALID_CREDENTIALS`.
26. `newPassword: "short"` → 400; `"alllowercase1"` → 400 (no uppercase); `"NoDigitsHere"` → 400.
27. `newPassword === currentPassword` → 400 `PASSWORD_UNCHANGED`.
28. After change, all the user's refresh tokens are gone; the old refresh token returns 401.
29. Auth matrix on all four endpoints.

## OpenAPI checklist

Add `/admin/users` (GET), `/admin/users/{id}` (PATCH), `/users/me` (GET, PATCH), `/users/me/password` (POST). Add a `PublicUser` schema and reference it from `register`'s 201 and `userinfo`'s 200 so all three stay identical. Document `ACCOUNT_DISABLED` as a new 401 variant on every authenticated route.

## Dependencies

None inbound. `purchaseCount` in the list response depends on **EPIC-2**; ship it as `0` if EPIC-2 has not landed. Audit entries depend on **EPIC-10 / DOJO-41**.
