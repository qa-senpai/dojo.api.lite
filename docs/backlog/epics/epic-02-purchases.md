# EPIC-2 — Purchases & Paid Access

> Prerequisite reading: [`_conventions.md`](_conventions.md)

**Priority:** Highest · **Stories:** 4 · **Points:** 16 · **Labels:** `purchases`, `monetisation`

## Goal

As a platform owner I want learners to purchase courses so that paid content is monetised and access-controlled.

## Current state

`MockCourse.purchaseCount` exists as a bare integer used only for the `_count.purchases` projection in `toListItem`. There is **no purchase record, no user↔course link, and no access control on paid content** — `isFree` on `MockChapter` is stored but never enforced anywhere. Any caller who can see a course sees every `videoUrl` in it.

## Target state

A `MockPurchase` record links user to course. `isFree: false` chapters become gated behind a completed purchase. `purchaseCount` becomes derived rather than hand-maintained.

## Data model changes

```ts
export interface MockPurchase {
  id: string;
  userId: string;
  courseId: string;
  amount: number;            // price actually charged, after any discount
  originalAmount: number;    // course price at time of purchase
  promoCode: string | null;  // EPIC-3
  status: 'COMPLETED' | 'REFUNDED';
  idempotencyKey: string | null;  // EPIC-10 / DOJO-42
  createdAt: Date;
  refundedAt: Date | null;
}

export const purchases: MockPurchase[] = [];
```

**Decision:** keep `MockCourse.purchaseCount` as a seeded starting value and expose `_count.purchases = purchaseCount + countPurchases(courseId)`. Seeded courses claim 12 and 5 purchases with no matching records; dropping the field would change existing list responses and break the current contract.

### New mock-db helpers

```ts
export function createPurchase(data: { userId: string; courseId: string; amount: number; originalAmount: number; promoCode?: string | null; idempotencyKey?: string | null }): MockPurchase;
export function findPurchase(userId: string, courseId: string): MockPurchase | undefined;
export function findPurchaseById(id: string): MockPurchase | undefined;
export function listPurchasesByUser(userId: string, opts: { page: number; limit: number }): { data: MockPurchase[]; total: number };
export function countPurchases(courseId: string): number;
export function hasAccess(userId: string | null, courseId: string): boolean;
export function refundPurchase(id: string): MockPurchase | undefined;
```

`hasAccess` returns `true` when a `COMPLETED` purchase exists — `REFUNDED` does not grant access.

## Proxy changes — required

`/api/purchases/**` is not in any allowlist, so it already requires a Bearer token. That is correct. `POST /api/courses/{courseId}/purchase` is a POST, so the public-GET matcher does not apply. **No proxy change needed** — but add an explicit test asserting `POST /api/courses/{id}/purchase` without a header is rejected, because the single-segment GET regex sits suspiciously close to this path.

## Endpoint contracts

### `POST /api/courses/{courseId}/purchase`

Auth: `requireAuth` (any role). Body: `{ promoCode?: string }`. Header: `Idempotency-Key` optional (DOJO-42).

```jsonc
// 201
{ "id": "pur_1001", "userId": "user_regular", "courseId": "course_ts",
  "amount": 29.99, "originalAmount": 29.99, "promoCode": null,
  "status": "COMPLETED", "createdAt": "2026-07-20T10:00:00.000Z" }
```

| Case | Status | Code |
| --- | --- | --- |
| Valid, published & priced course | 201 | — |
| Same user, same course, already COMPLETED | 409 | `ALREADY_PURCHASED` |
| Same user, previously REFUNDED | 201 | re-purchase allowed |
| Unpublished course, USER | 404 | `COURSE_NOT_FOUND` |
| Unpublished course, ADMIN | 409 | `COURSE_NOT_PUBLISHED` |
| `price` is `null` | 409 | `COURSE_NOT_PURCHASABLE` |
| Unknown `courseId` | 404 | `COURSE_NOT_FOUND` |
| No token | 401 | `Unauthorized` |
| `client_credentials` token | 403 | `USER_TOKEN_REQUIRED` |

The unpublished-course split is deliberate: a USER must not learn that `course_draft` exists, while an ADMIN gets a diagnosable error.

### `GET /api/purchases`

Auth: `requireAuth`. Query: `page`, `limit`, `userId` (ADMIN only).

```jsonc
// 200
{ "data": [
    { "id": "pur_1001", "amount": 29.99, "status": "COMPLETED",
      "createdAt": "...",
      "course": { "id": "course_ts", "title": "Introduction to TypeScript",
                  "slug": "introduction-to-typescript", "imageUrl": "..." } }
  ],
  "pagination": { "page": 1, "limit": 20, "total": 1, "totalPages": 1 } }
```

Sorted `createdAt` desc. A USER passing `?userId=` for anyone but themselves → 403 `FORBIDDEN`. Passing their own id is allowed.

### `GET /api/courses/{courseId}/chapters/{chapterId}`

Auth: optional. **This is the gate.**

| Chapter | Caller | Status | `videoUrl` |
| --- | --- | --- | --- |
| `isFree: true` | anonymous | 200 | present |
| `isFree: false` | anonymous | 402 | omitted |
| `isFree: false` | USER without purchase | 402 | omitted |
| `isFree: false` | USER with COMPLETED purchase | 200 | present |
| `isFree: false` | USER with REFUNDED purchase | 402 | omitted |
| `isFree: false` | ADMIN | 200 | present |
| unpublished chapter | non-ADMIN | 404 | — |

402 body includes `{ "error": "PAYMENT_REQUIRED", "courseId": "...", "price": 29.99 }` so a client can route straight to checkout.

### `POST /api/purchases/{id}/refund`

Auth: `requireAdmin`. Sets `status: 'REFUNDED'`, `refundedAt: now`.

| Case | Status | Code |
| --- | --- | --- |
| Valid, within window | 200 | — |
| Already refunded | 409 | `ALREADY_REFUNDED` |
| Older than `REFUND_WINDOW_DAYS` (default 14) | 422 | `REFUND_WINDOW_EXPIRED` |
| Unknown id | 404 | `PURCHASE_NOT_FOUND` |
| USER token | 403 | `Forbidden` |

## Stories

### DOJO-6 — Purchase a course (5 pts, Highest)

> As a learner I want to purchase a published course so that I unlock its paid chapters.

- Given an authenticated USER and a published, priced course, POST returns 201 with `status: "COMPLETED"` and `amount` equal to the course price.
- Purchasing the same course twice returns 409 `ALREADY_PURCHASED`; exactly one record exists afterwards.
- Purchasing an unpublished course returns 404 for USER and 409 `COURSE_NOT_PUBLISHED` for ADMIN.
- Purchasing a course with `price: null` returns 409 `COURSE_NOT_PURCHASABLE`.
- `_count.purchases` in `GET /api/courses` increases by one.
- A `client_credentials` token receives 403 `USER_TOKEN_REQUIRED` — machine clients cannot own courses.
- `originalAmount` equals `amount` when no promo code is applied.

### DOJO-7 — List my purchases (3 pts, High)

> As a learner I want to see my purchase history so that I know what I own and what I paid.

- `GET /api/purchases` returns only the caller's purchases, newest first, each with an embedded course summary (`id`, `title`, `slug`, `imageUrl`).
- An ADMIN passing `?userId=user_regular` sees that user's purchases.
- A USER passing `?userId=user_admin` receives 403; passing their own id returns 200.
- Pagination uses the standard envelope, defaults `page: 1`, `limit: 20`, `limit` clamped to 50.
- Anonymous calls return 401.
- A user with no purchases gets 200 with `data: []` and `total: 0`, not 404.
- REFUNDED purchases still appear in the list, flagged by `status`.

### DOJO-8 — Enforce paid chapter access (5 pts, Highest)

> As a platform owner I want paid chapter content gated so that only purchasers can watch it.

- A chapter with `isFree: false` and no purchase returns 402 `PAYMENT_REQUIRED` with `videoUrl` **absent from the payload**, not merely null.
- The same chapter after a completed purchase returns 200 including `videoUrl`.
- `isFree: true` chapters are fully readable anonymously.
- ADMIN always receives the full payload regardless of purchase.
- `GET /api/courses/{courseId}` gains `isPurchased` and `hasAccess` booleans reflecting the caller; both are `false` for anonymous.
- A REFUNDED purchase revokes access — same 402 as never having purchased.
- Regression: the nested `chapters` array in `GET /api/courses/{courseId}` must **also** strip `videoUrl` from locked chapters. This is the leak most likely to be missed.

### DOJO-9 — Refund a purchase (3 pts, Low)

> As a support agent I want to refund a purchase so that a learner can be reimbursed and access revoked.

- ADMIN POST to `/api/purchases/{id}/refund` sets `status: "REFUNDED"` and returns 200.
- Refunding twice returns 409 `ALREADY_REFUNDED`.
- After a refund the learner receives 402 on previously accessible paid chapters.
- Purchases older than 14 days return 422 `REFUND_WINDOW_EXPIRED`; the window is a module constant, not a literal.
- A USER calling the endpoint receives 403.
- `_count.purchases` decreases by one after a refund.
- An audit entry is written (EPIC-10 / DOJO-41) — no-op until that lands.

## Test plan

`tests/purchases.test.ts` — `resetDb()` in `beforeEach`, log in as USER and ADMIN in `beforeAll`.

**Happy paths**
1. USER purchases `course_ts` → 201, `amount: 29.99`.
2. USER lists purchases → 1 item with embedded course summary.
3. USER reads `ch_ts_2` (paid) after purchase → 200 with `videoUrl`.
4. ADMIN refunds → 200, `status: REFUNDED`.

**Access gate (the core matrix)**
5. Anonymous reads `ch_ts_1` (`isFree: true`) → 200 with `videoUrl`.
6. Anonymous reads `ch_ts_2` (`isFree: false`) → 402, no `videoUrl` key.
7. USER without purchase reads `ch_ts_2` → 402.
8. USER with purchase reads `ch_ts_2` → 200.
9. USER after refund reads `ch_ts_2` → 402.
10. ADMIN reads `ch_ts_2` with no purchase → 200.
11. **Leak check:** `GET /api/courses/course_ts` as anonymous — every chapter with `isFree: false` has no `videoUrl` key.

**Negative / edge**
12. Double purchase → 409, and `listPurchasesByUser` still returns exactly 1.
13. Purchase `course_draft` as USER → 404; as ADMIN → 409.
14. Purchase a `price: null` course → 409 (create one via `createCourse`, which sets `price: null`).
15. USER requests `?userId=user_admin` → 403.
16. Refund twice → 409.
17. Refund a 20-day-old purchase (inject `createdAt`) → 422.
18. Auth matrix on POST purchase, GET purchases, POST refund.
19. `client_credentials` token purchasing → 403.

## OpenAPI checklist

Add `/courses/{courseId}/purchase` (POST), `/purchases` (GET), `/purchases/{id}/refund` (POST), `/courses/{courseId}/chapters/{chapterId}` (GET). Add `Purchase` schema, `402` response with `PAYMENT_REQUIRED`. Update the `Course` detail schema with `isPurchased` and `hasAccess`.

## Dependencies

Depends on **EPIC-1** (chapter endpoints must exist before they can be gated). Blocks **EPIC-3** (promo codes apply at checkout) and **EPIC-4** (progress requires access).
