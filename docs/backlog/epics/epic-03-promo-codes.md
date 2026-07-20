# EPIC-3 — Promo Codes & Discounts

> Prerequisite reading: [`_conventions.md`](_conventions.md)

**Priority:** Medium · **Stories:** 2 · **Points:** 10 · **Labels:** `promo`, `monetisation`

## Goal

As a marketing manager I want to issue discount codes so that I can run campaigns without changing course prices.

## Current state

Nothing. No promo entity, no discount logic, no checkout hook. `MockCourse.price` is charged as-is.

## Target state

Admin-managed promo codes with validity windows and usage caps, a dry-run validation endpoint, and application at checkout that records what was actually charged.

## Data model changes

```ts
export interface MockPromoCode {
  id: string;
  code: string;                    // stored UPPERCASE
  discountPercent: number | null;  // 1..100
  discountAmount: number | null;   // absolute, same currency as price
  courseIds: string[];             // empty = applies to all courses
  validFrom: Date;
  validUntil: Date | null;         // null = no expiry
  maxUses: number | null;          // null = unlimited
  usedCount: number;
  isActive: boolean;               // soft-delete flag
  createdAt: Date;
}

export const promoCodes: MockPromoCode[] = [];
```

**Invariant:** exactly one of `discountPercent` / `discountAmount` is non-null. Enforce in Zod with `.refine()`, not in the handler.

**Seed two codes** so tests have fixtures without setup:
- `WELCOME10` — 10%, no course restriction, no expiry, `maxUses: null`.
- `EXPIRED50` — 50%, `validUntil` in the past. Used exclusively for the expiry test.

### New mock-db helpers

```ts
export function createPromoCode(data: Omit<MockPromoCode, 'id' | 'usedCount' | 'createdAt' | 'isActive'>): MockPromoCode;
export function findPromoByCode(code: string): MockPromoCode | undefined;   // case-insensitive
export function listPromoCodes(opts: { includeInactive: boolean }): MockPromoCode[];
export function updatePromoCode(id: string, data: Partial<MockPromoCode>): MockPromoCode | undefined;
export function deactivatePromoCode(id: string): boolean;
export function incrementPromoUse(id: string): void;
export function hasUserUsedPromo(userId: string, code: string): boolean;   // reads purchases[]
```

`hasUserUsedPromo` scans `purchases[]` for `promoCode` matches rather than keeping a second table — the purchase record is already the source of truth.

## Discount calculation

One shared pure function, unit-tested independently of any route:

```ts
export function applyDiscount(price: number, promo: MockPromoCode): number {
  const discounted = promo.discountPercent !== null
    ? price * (1 - promo.discountPercent / 100)
    : price - promo.discountAmount!;
  return Math.max(0, Math.round(discounted * 100) / 100);
}
```

Rules this encodes, all of which need a test:
- Rounds to 2 decimals (`29.99` at 10% → `26.99`, not `26.991`).
- Never goes below zero — a `discountAmount: 100` on a `29.99` course yields `0`, not `-70.01`.
- A resulting `0` is a valid purchase, not an error.

## Proxy changes

`/api/promo-codes/**` is not allowlisted, so it requires a Bearer token already. `POST /api/promo-codes/validate` requires auth by design — anonymous code-guessing is exactly what rate limiting exists to stop. **No proxy change needed.**

## Endpoint contracts

### `POST /api/promo-codes` — ADMIN

```jsonc
// request
{ "code": "SUMMER25", "discountPercent": 25, "courseIds": ["course_ts"],
  "validFrom": "2026-07-01T00:00:00Z", "validUntil": "2026-08-31T23:59:59Z", "maxUses": 100 }
```

| Case | Status | Code |
| --- | --- | --- |
| Valid | 201 | — |
| Both `discountPercent` and `discountAmount` | 400 | `VALIDATION_ERROR` |
| Neither | 400 | `VALIDATION_ERROR` |
| `discountPercent` 0 or 101 | 400 | `VALIDATION_ERROR` |
| `discountAmount` ≤ 0 | 400 | `VALIDATION_ERROR` |
| Duplicate code (case-insensitive) | 409 | `CODE_EXISTS` |
| `validUntil` before `validFrom` | 400 | `INVALID_DATE_RANGE` |
| Unknown id in `courseIds` | 400 | `COURSE_NOT_FOUND` |
| USER | 403 | `Forbidden` |

`code` is uppercased on write; `summer25` and `SUMMER25` collide.

### `GET /api/promo-codes` — ADMIN

Returns codes with `usedCount` and a derived `remainingUses`. `?includeInactive=true` includes soft-deleted ones (default `false`).

### `PATCH /api/promo-codes/{id}` — ADMIN

Mutable: `validUntil`, `maxUses`, `isActive`, `courseIds`. **Immutable:** `code`, `discountPercent`, `discountAmount` — changing the discount of a code already used would make historical purchases unexplainable. Attempting either returns 400 `FIELD_IMMUTABLE`.

### `DELETE /api/promo-codes/{id}` — ADMIN

Soft delete: sets `isActive: false`, returns 204. The record survives so `purchases[].promoCode` still resolves.

### `POST /api/promo-codes/validate` — `requireAuth`

Dry run. Creates nothing.

```jsonc
// request
{ "code": "WELCOME10", "courseId": "course_ts" }
// 200
{ "code": "WELCOME10", "originalPrice": 29.99, "discount": 3.00, "finalPrice": 26.99 }
```

| Case | Status | Code |
| --- | --- | --- |
| Valid | 200 | — |
| Unknown code | 404 | `PROMO_NOT_FOUND` |
| `isActive: false` | 404 | `PROMO_NOT_FOUND` |
| `validUntil` in the past | 422 | `PROMO_EXPIRED` |
| `validFrom` in the future | 422 | `PROMO_NOT_ACTIVE` |
| `usedCount >= maxUses` | 422 | `PROMO_USAGE_EXCEEDED` |
| `courseIds` set and course not in it | 422 | `PROMO_NOT_APPLICABLE` |
| Caller already used this code | 422 | `PROMO_ALREADY_USED` |
| Course already purchased | 409 | `ALREADY_PURCHASED` |

A soft-deleted code returns 404, not 422 — deactivated codes must be indistinguishable from nonexistent ones so an attacker cannot enumerate retired campaigns.

### `POST /api/courses/{courseId}/purchase` — extended

Accepts `{ promoCode?: string }`. On success: `amount` is discounted, `originalAmount` is the list price, `promoCode` is stored, `usedCount` increments. Every failure code from `/validate` applies identically — share one `resolvePromo()` helper so the two endpoints cannot drift.

## Stories

### DOJO-10 — Manage promo codes (5 pts, Medium)

> As a marketing manager I want to CRUD promo codes so that I can run time-boxed campaigns.

- ADMIN can create a code with `code`, exactly one of `discountPercent` (1..100) / `discountAmount` (>0), `validFrom`, `validUntil`, `maxUses`.
- Supplying both or neither discount field returns 400.
- Codes are unique case-insensitively; duplicates return 409 `CODE_EXISTS`.
- `GET /api/promo-codes` lists codes with `usedCount` and `remainingUses`; USER receives 403.
- `DELETE` soft-deletes so historical purchases keep their reference; the code then resolves as 404 on validate.
- `PATCH` rejects changes to `code` and the discount fields with 400 `FIELD_IMMUTABLE`.
- `validUntil` before `validFrom` returns 400 `INVALID_DATE_RANGE`.

### DOJO-11 — Validate and apply a promo code (5 pts, Medium)

> As a learner I want to apply a promo code at checkout so that I pay a reduced price.

- `POST /api/promo-codes/validate` returns `originalPrice`, `discount` and `finalPrice` without creating a purchase — assert `purchases.length` is unchanged.
- Expired, not-yet-active and exhausted codes return 422 with `PROMO_EXPIRED`, `PROMO_NOT_ACTIVE`, `PROMO_USAGE_EXCEEDED` respectively.
- An unknown or deactivated code returns 404 `PROMO_NOT_FOUND`.
- Passing `promoCode` to the purchase endpoint stores the code, charges the discounted `amount`, records `originalAmount`, and increments `usedCount`.
- A code cannot be used twice by the same user → 422 `PROMO_ALREADY_USED`.
- A course-scoped code applied to a different course returns 422 `PROMO_NOT_APPLICABLE`.
- Discount is rounded to 2 decimals and floored at 0.
- Validation and application share one resolver — a test asserts both endpoints return the same code for the same bad input.

## Test plan

`tests/promo-codes.test.ts` — `resetDb()` in `beforeEach`.

**Unit (`applyDiscount`, no HTTP)**
1. `29.99` @ 10% → `26.99`.
2. `49.99` @ 33% → `33.49` (rounding).
3. `29.99` − `100` → `0`, never negative.
4. `29.99` @ 100% → `0`.

**Happy paths**
5. ADMIN creates `SUMMER25` → 201.
6. USER validates `WELCOME10` on `course_ts` → 200, `finalPrice: 26.99`, `purchases` still empty.
7. USER purchases with `WELCOME10` → 201, `amount: 26.99`, `originalAmount: 29.99`, `usedCount: 1`.
8. ADMIN lists codes → `WELCOME10` shows `usedCount: 1`.

**Negative / edge**
9. Create with both discount fields → 400.
10. Create with neither → 400.
11. Create `welcome10` (lowercase duplicate) → 409.
12. Create with `validUntil < validFrom` → 400.
13. Validate `EXPIRED50` → 422 `PROMO_EXPIRED`.
14. Validate a future-dated code → 422 `PROMO_NOT_ACTIVE`.
15. Create `maxUses: 1`, consume it, validate again → 422 `PROMO_USAGE_EXCEEDED`.
16. Same user reuses a code on a second course → 422 `PROMO_ALREADY_USED`.
17. Course-scoped code on the wrong course → 422 `PROMO_NOT_APPLICABLE`.
18. Soft-delete a code, then validate → 404 (not 422).
19. PATCH `discountPercent` → 400 `FIELD_IMMUTABLE`.
20. Auth matrix on all five endpoints.
21. **Drift check:** for each bad input, `/validate` and `/purchase` return the same status and code.

## OpenAPI checklist

Add `/promo-codes` (GET, POST), `/promo-codes/{id}` (PATCH, DELETE), `/promo-codes/validate` (POST). Add `PromoCode` and `PromoValidationResult` schemas. Extend the purchase request body schema with `promoCode`.

## Dependencies

Depends on **EPIC-2** — there is no checkout to discount until purchases exist.
