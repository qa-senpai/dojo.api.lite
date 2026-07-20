# EPIC-6 — Blog Content Lifecycle

> Prerequisite reading: [`_conventions.md`](_conventions.md)

**Priority:** Medium · **Stories:** 4 · **Points:** 13 · **Labels:** `posts`, `cms`

## Goal

As an editor I want a full authoring lifecycle for posts so that content can be drafted, scheduled and retired.

## Current state

`GET /api/posts` and `POST /api/posts` exist. Everything else is missing, and the existing pair has three quirks that constrain this epic:

1. **`GET /api/posts` returns a bare array**, not an envelope:
   ```ts
   export async function GET() { return NextResponse.json(listPosts()); }
   ```
   Adding pagination is therefore a **breaking change** to an existing public contract. It is scheduled here rather than in EPIC-10 so it happens once.
2. **`listPosts()` hard-filters `isPublished`** with no parameter to bypass it. Admins cannot see drafts at all — a post created with `isPublished: false` becomes immediately invisible to its own author.
3. **`GET` takes no `req` argument**, so it cannot read auth or query params. The signature must change to `GET(req: Request)`.

There is no read-one, update or delete route. `findPostBySlug` exists in mock-db but is used only for slug-collision detection in `POST`.

## Target state

Full CRUD by slug, a three-state lifecycle (draft / scheduled / published), tag and search filtering, and a paginated envelope.

## Data model changes

`MockPost` is unchanged — `isPublished` + `publishedAt` already carry enough information to express all three states:

| State | `isPublished` | `publishedAt` |
| --- | --- | --- |
| Draft | `false` | `null` |
| Scheduled | `true` | future date |
| Published | `true` | past date or now |

**No `status` enum is added.** Deriving state from the two existing fields avoids a migration and a redundant source of truth. The derivation lives in one helper:

```ts
export function postState(p: MockPost): 'draft' | 'scheduled' | 'published' {
  if (!p.isPublished) return 'draft';
  return (p.publishedAt?.getTime() ?? 0) > Date.now() ? 'scheduled' : 'published';
}
```

Scheduling is evaluated **on read**. No background job, no cron — a scheduled post simply becomes visible the first time someone reads after its timestamp passes.

### Changed and new mock-db helpers

```ts
// CHANGED — gains options; the no-arg behaviour must be preserved for callers that pass nothing
export function listPosts(opts?: {
  page?: number; limit?: number;
  tagSlug?: string | null; search?: string | null;
  status?: 'draft' | 'scheduled' | 'published' | 'all';
  includeUnpublished?: boolean;      // ADMIN only, set by the handler, never by the client
}): { data: ReturnType<typeof toPostView>[]; total: number };

export function findPostBySlugView(slug: string): ReturnType<typeof toPostView> | undefined;
export function updatePost(slug: string, data: Partial<MockPost>): ReturnType<typeof toPostView> | undefined;
export function deletePost(slug: string): boolean;
export function postState(p: MockPost): 'draft' | 'scheduled' | 'published';
```

`includeUnpublished` is a handler-controlled flag deliberately separate from the client's `status` param — the client can never set it directly. This is the mechanism that keeps drafts private.

## Proxy changes — required

`GET /api/posts/{slug}` is two segments and does not match `pathname === '/api/posts'`. Anonymous readers would get 401 on every article. Update:

```ts
pathname === '/api/posts' ||
pathname.match(/^\/api\/posts\/[^/]+$/) ||
```

## Endpoint contracts

### `GET /api/posts` — public, **breaking change**

```jsonc
// 200 — was a bare array
{ "data": [ { "id": "post_ts_intro", "title": "...", "slug": "...",
              "excerpt": "...", "content": "...", "imageUrl": null,
              "isPublished": true, "publishedAt": "2026-01-15T00:00:00.000Z",
              "state": "published", "tags": [ { "id": "tag_ts", ... } ],
              "createdAt": "...", "updatedAt": "..." } ],
  "pagination": { "page": 1, "limit": 20, "total": 1, "totalPages": 1 } }
```

Query: `page`, `limit` (max 50), `tag` (slug), `search` (title + excerpt), `status`.

`status` handling is role-dependent and must not leak:

| `status` | Anonymous / USER | ADMIN |
| --- | --- | --- |
| omitted | published only | published only |
| `published` | published only | published only |
| `draft` | **published only** (silently ignored, 200) | drafts |
| `scheduled` | **published only** (silently ignored, 200) | scheduled |
| `all` | **published only** (silently ignored, 200) | everything |

Non-admins get 200 with published posts rather than 403. A 403 would confirm that drafts exist; silently narrowing the scope reveals nothing. This is an intentional deviation from the "invalid input → 400" rule elsewhere and needs a comment in the handler explaining why.

An unrecognised `status` value (e.g. `?status=bogus`) **does** return 400 `VALIDATION_ERROR` for everyone — that is a client bug, not an authorization boundary.

Sort: `publishedAt` desc, `createdAt` desc as tie-breaker. Drafts (`publishedAt: null`) sort by `createdAt` desc at the end of the list.

### `GET /api/posts/{slug}` — public

Returns the full post including `content` and resolved `tags`.

| Case | Anonymous / USER | ADMIN |
| --- | --- | --- |
| Published | 200 | 200 |
| Draft | 404 `POST_NOT_FOUND` | 200 |
| Scheduled (future) | 404 `POST_NOT_FOUND` | 200 |
| Unknown slug | 404 `POST_NOT_FOUND` | 404 |

`publishedAt` is ISO 8601. Lookup is case-insensitive.

### `PATCH /api/posts/{slug}` — ADMIN

Partial body: `title`, `excerpt`, `content`, `imageUrl`, `isPublished`, `tagIds`, `publishedAt`, `slug`.

Publishing semantics, which are the subtle part:

- `isPublished: false → true` **and** `publishedAt` is currently `null` → set `publishedAt = now`.
- `isPublished: false → true` **and** `publishedAt` already set → keep the existing value (re-publishing a previously published post preserves its original date).
- `isPublished: true → false` → **leave `publishedAt` untouched**. Unpublishing is not un-dating; the post returns to draft but remembers when it first went live.
- An explicit `publishedAt` in the body always wins.

Slug semantics: changing `title` does **not** change the slug. This deliberately differs from `PATCH /api/courses/{courseId}`, which regenerates the slug from the title on every title change. Post slugs are public URLs and silently rotating them breaks inbound links. To change a post slug the client passes `slug` explicitly; a collision returns 409 `SLUG_EXISTS` rather than the `-${Date.now()}` suffix used elsewhere.

`tagIds` referencing an unknown tag → 400 `TAG_NOT_FOUND`.

`{}` → 400 `EMPTY_PATCH`.

### `DELETE /api/posts/{slug}` — ADMIN

Hard delete, 204 with no body. Unknown slug → 404.

## Stories

### DOJO-19 — Read a single post (2 pts, High)

> As a reader I want to open one post by slug so that I can read the full article.

- `GET /api/posts/{slug}` returns the post with its resolved `tags` array and full `content`.
- A draft returns 404 for anonymous and USER, 200 for ADMIN.
- A scheduled post with a future `publishedAt` returns 404 for anonymous, 200 for ADMIN.
- Unknown slug returns 404 `POST_NOT_FOUND`.
- `publishedAt` is ISO 8601; `state` is included in the payload.
- Lookup is case-insensitive.
- `proxy.ts` permits the anonymous GET (dedicated proxy test).

### DOJO-20 — Update and delete a post (5 pts, Medium)

> As an editor I want to edit and remove posts so that content stays accurate.

- `PATCH` accepts a partial body of `title`, `excerpt`, `content`, `imageUrl`, `isPublished`, `tagIds`.
- First-time publish sets `publishedAt` to now; re-publishing preserves the original `publishedAt`.
- Unpublishing leaves `publishedAt` untouched.
- Changing `title` does **not** change the slug; passing `slug` explicitly does, and a collision returns 409 `SLUG_EXISTS`.
- `tagIds` with an unknown id returns 400 `TAG_NOT_FOUND`.
- `{}` returns 400 `EMPTY_PATCH`.
- `DELETE` returns 204 and the post disappears from listings and by-slug reads.
- Both require ADMIN; USER 403, anonymous 401.

### DOJO-21 — Post listing filters and drafts (3 pts, Medium)

> As an editor I want to list drafts and filter posts so that I can manage the editorial pipeline.

- `GET /api/posts` returns the paginated envelope — **this replaces the bare array and is a breaking change** noted in the OpenAPI description.
- Supports `page`, `limit` (max 50), `tag` (slug), `search` over title and excerpt.
- `status=draft|scheduled|published|all` is honoured for ADMIN only; non-admins silently receive published posts with 200, never 403.
- An unrecognised `status` value returns 400 for everyone.
- Sorted `publishedAt` desc with `createdAt` desc as tie-breaker; drafts sort last.
- `tag` referencing an unknown slug returns 200 with `data: []`, not 404.
- Combining `tag` and `search` uses AND semantics.

### DOJO-22 — Schedule post publication (3 pts, Low)

> As an editor I want to schedule a post so that it becomes public at a chosen time.

- A post with `isPublished: true` and a future `publishedAt` stays hidden from public listings and by-slug reads until that time passes.
- A past `publishedAt` publishes immediately.
- `GET /api/posts?status=scheduled` lists future-dated posts for ADMIN.
- The scheduling check happens on read, so no background job exists — a test that advances the clock past `publishedAt` sees the post appear with no other action.
- `state` in the response is `draft`, `scheduled` or `published`, derived from `isPublished` + `publishedAt` with no stored enum.
- Scheduling a post that is already published moves its visibility back into the future (valid, not an error).

## Test plan

`tests/posts.test.ts` — `resetDb()` in `beforeEach`. Use `jest.useFakeTimers().setSystemTime(...)` for the scheduling cases.

**Happy paths**
1. Anonymous `GET /api/posts` → envelope with 1 published post, `state: "published"`.
2. Anonymous `GET /api/posts/getting-started-with-typescript` → 200 with `content` and 2 tags.
3. ADMIN creates a draft → 201; anonymous list still returns 1 post.
4. ADMIN patches the draft `{isPublished: true}` → `publishedAt` set to now; anonymous list returns 2.
5. ADMIN deletes it → 204; anonymous list back to 1.

**Publish-date semantics**
6. Publish → unpublish → assert `publishedAt` is unchanged.
7. Unpublish → re-publish → assert `publishedAt` is still the *original* date, not now.
8. Explicit `publishedAt` in the body overrides both rules.

**Scheduling**
9. Patch `{isPublished: true, publishedAt: <+1h>}` → `state: "scheduled"`; anonymous list excludes it; anonymous by-slug → 404.
10. Advance fake clock past the timestamp → same post now appears anonymously with `state: "published"`, no write in between.
11. ADMIN `?status=scheduled` → returns it before the clock advances.

**Draft privacy**
12. USER `?status=draft` → 200 with published posts only, **not** 403 and **not** drafts.
13. USER `?status=all` → 200, published only.
14. Anonymous by-slug on a draft → 404; ADMIN → 200.
15. `?status=bogus` → 400 for both USER and ADMIN.

**Filtering & pagination**
16. `?tag=typescript` → 1 post; `?tag=nonexistent` → 200 `data: []`.
17. `?search=TypeScript` → matches title case-insensitively.
18. `?tag=typescript&search=nothing` → `data: []` (AND).
19. `?limit=100` → clamped to 50.
20. `?page=99` → 200 with empty `data`, not 404.
21. Sort order: seed a second published post with an older date, assert newest first.

**Slug behaviour**
22. Patch `{title: "Completely New Title"}` → slug unchanged.
23. Patch `{slug: "new-slug"}` → slug changes; old slug 404s.
24. Patch `{slug: "getting-started-with-typescript"}` on another post → 409 `SLUG_EXISTS`.

**Negative**
25. Patch `{}` → 400 `EMPTY_PATCH`.
26. Patch `{tagIds: ["tag_bogus"]}` → 400 `TAG_NOT_FOUND`.
27. Auth matrix on PATCH and DELETE.
28. Proxy test: anonymous `GET /api/posts/{slug}` not blocked; `PATCH` blocked.

**Breaking-change regression**
29. Assert the response has `data` and `pagination` keys and is not an array — this test documents the intentional break.

## OpenAPI checklist

Add `/posts/{slug}` (GET, PATCH, DELETE). **Rewrite the `/posts` GET 200 schema** from `array` to the paginated envelope and flag the breaking change in its `description`. Add `state` to the `Post` schema. Add `page`, `limit`, `tag`, `search`, `status` parameters.

## Dependencies

Depends on **EPIC-5** (tag filtering needs `findTagBySlug`; `TAG_NOT_FOUND` validation needs the tag resource).
