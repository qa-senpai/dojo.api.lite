# Dojo API — Lite: Epic specifications

Ten epic specs, one file each, expanded from [`../dojo-api-backlog.csv`](../dojo-api-backlog.csv) with enough detail to generate both implementation and tests.

**Start with [`_conventions.md`](_conventions.md)** — shared contracts, the auth matrix, the test harness, and two gotchas that will otherwise break generated tests.

| # | Epic | Priority | Stories | Points | Depends on |
| --- | --- | --- | --- | --- | --- |
| 1 | [Chapters & Curriculum](epic-01-chapters.md) | Highest | 5 | 19 | — |
| 2 | [Purchases & Paid Access](epic-02-purchases.md) | Highest | 4 | 16 | 1 |
| 3 | [Promo Codes & Discounts](epic-03-promo-codes.md) | Medium | 2 | 10 | 2 |
| 4 | [Learning Progress](epic-04-progress.md) | High | 3 | 9 | 1, 2 |
| 5 | [Tags & Content Discovery](epic-05-discovery.md) | High | 4 | 13 | — |
| 6 | [Blog Content Lifecycle](epic-06-posts.md) | Medium | 4 | 13 | 5 |
| 7 | [User & Admin Management](epic-07-users.md) | High | 4 | 14 | — |
| 8 | [Auth Hardening & OAuth Clients](epic-08-auth-hardening.md) | Highest | 7 | 33 | — |
| 9 | [Media, Uploads & Attachments](epic-09-media.md) | Medium | 3 | 13 | 1, 2, 8 |
| 10 | [Platform Quality & Observability](epic-10-platform.md) | High | 7 | 28 | 2, 7 |

**Total: 43 stories, 168 points.**

## Each file contains

- **Current state** — what the code does today, with the specific quirks and bugs that constrain the work.
- **Data model changes** — exact `Mock*` interfaces and mock-db helper signatures.
- **Proxy changes** — whether `src/proxy.ts` needs an allowlist change, and the exact regex. Easy to miss, breaks anonymous access when missed.
- **Endpoint contracts** — request/response bodies and a status/error-code table per endpoint.
- **Stories** — the acceptance criteria.
- **Test plan** — numbered scenarios, grouped happy path / negative / edge / security.
- **OpenAPI checklist** — what to add to `openapi.json`, which nothing generates automatically.

## Suggested order

1. **DOJO-43** (spec sync test) first — 3 points, and it guards every later epic's `openapi.json` update.
2. **EPIC-8** and **EPIC-1** in parallel — independent, both Highest.
3. **EPIC-2**, then **EPIC-4** and **EPIC-3**.
4. **EPIC-5** → **EPIC-6**; **EPIC-7** any time.
5. **EPIC-10**'s DOJO-37 + DOJO-38 as one breaking release, late.
6. **EPIC-9** last — lowest value, depends on the most.

## Cross-epic conflicts, already resolved

Three decisions are made in one place and referenced from the others. If you generate code from a single epic file in isolation, check these first:

| Question | Decision | Where |
| --- | --- | --- |
| Pagination key: `pagination` or `meta`? | `pagination` — matches shipped code | EPIC-10 |
| Oversized `limit`: clamp or 400? | 400, max 50 — replaces the current silent clamp | EPIC-10 (raised in EPIC-7) |
| Normalise the OAuth error shape? | No — RFC 6749 requires it, `/oauth/token` is excluded | EPIC-10 (detailed in EPIC-8) |

## Known live bug found while writing these

`GET /api/courses?page=abc` returns `{"page": null, "limit": null, "totalPages": null}` with an empty `data` array, and a 200 status.

`parseInt('abc')` is `NaN`; `Math.max(1, NaN)` is `NaN`, so the clamp does not clamp. `JSON.stringify` then turns `NaN` into `null`, so the client sees nulls rather than an error. `slice(NaN, NaN)` yields `[]`, so the response looks like "no results" instead of "bad request". Same for `?limit=abc`.

Verified against the current code. Fixed by DOJO-37; regression test listed there as scenario 1.
