# EPIC-5 — Tags & Content Discovery

> Prerequisite reading: [`_conventions.md`](_conventions.md)

**Priority:** High · **Stories:** 4 · **Points:** 13 · **Labels:** `discovery`, `search`, `tags`

## Goal

As a visitor I want to search, filter and sort content so that I can find relevant courses and posts quickly.

## Current state

- `MockTag` and `tags[]` exist and are seeded (`tag_ts`, `tag_next`, `tag_tutorial`), and `toPostView` resolves `tagIds` → tag objects. **There is no `/api/tags` endpoint** — tags can be read only as a side effect of reading posts, and can never be created.
- `GET /api/categories` is read-only. `POST` exists; there is no `PATCH` or `DELETE`.
- `listCourses()` supports exactly three filters: `categorySlug` (single), `search` (title + description, case-insensitive `includes`), and admin visibility. Sort is hardcoded `createdAt` desc.
- Courses are addressable by id only. `findCourseBySlug` exists in mock-db but no route uses it for lookup — it is used solely for collision detection when generating slugs.

## Target state

Tags become a managed resource; categories gain update/delete; the course list gains real filtering and sorting; courses become addressable by slug.

## Data model changes

`MockTag` is unchanged. Add derived counts only.

### New mock-db helpers

```ts
export function listTags(): (MockTag & { postCount: number })[];
export function findTagBySlug(slug: string): MockTag | undefined;
export function createTag(data: { name: string; slug: string }): MockTag;
export function updateTag(id: string, data: { name: string; slug: string }): MockTag | undefined;
export function deleteTag(id: string): boolean;          // also strips id from posts[].tagIds
export function updateCategory(id: string, data: { name: string; slug: string }): MockCategory | undefined;
export function deleteCategory(id: string, force: boolean): 'deleted' | 'in-use' | 'not-found';
export function countCoursesInCategory(id: string): number;
```

`deleteCategory` returns a discriminated string rather than a boolean because the handler needs to distinguish 404 from 409.

## Extended `listCourses()` signature

```ts
export function listCourses(opts: {
  page: number;
  limit: number;
  categorySlugs?: string[] | null;   // was: categorySlug?: string | null
  search?: string | null;
  minPrice?: number | null;
  maxPrice?: number | null;
  isFree?: boolean | null;
  sort?: 'createdAt' | 'price' | 'title' | 'popularity';
  order?: 'asc' | 'desc';
  isAdmin: boolean;
}): { data: ReturnType<typeof toListItem>[]; total: number };
```

**Backwards compatibility:** `categorySlug` becomes `categorySlugs` (array). The existing single-value `?category=web-development` must keep working — parse repeated params into an array, and a single param into a one-element array. A regression test asserts the old query string still behaves identically.

### Filter semantics

- Multiple `category` params combine with **OR** (a course in *any* named category matches).
- Different filter types combine with **AND** (`?category=web-development&maxPrice=30` = web AND ≤30).
- `isFree=true` matches `price === null || price === 0`. It is mutually exclusive with `minPrice`/`maxPrice` — combining them returns 400 `CONFLICTING_FILTERS`.
- `search` keeps its current behaviour: case-insensitive substring over `title` and `description`.
- Unpublished courses stay excluded for non-admins **regardless of any filter** — this is the security-relevant assertion.

### Sort semantics

| `sort` | Field | Tie-breaker |
| --- | --- | --- |
| `createdAt` (default) | `createdAt` | `id` |
| `price` | `price`, nulls last in both orders | `createdAt` desc |
| `title` | `localeCompare` | `id` |
| `popularity` | `purchaseCount + countPurchases(id)` | `createdAt` desc |

Nulls-last for price in *both* directions is a deliberate choice: a `price: null` course is "unpriced", not "free", and should never top a cheapest-first list.

Invalid `sort` or `order` → 400 listing allowed values. Do not silently fall back to the default.

## Proxy changes — required

`GET /api/courses/slug/{slug}` has two segments after `/api/courses`, so it does **not** match the single-segment public-GET regex and would 401 anonymously. `GET /api/tags` is a new public path. Update:

```ts
pathname === '/api/tags' ||
pathname.match(/^\/api\/courses\/slug\/[^/]+$/) ||
```

## Endpoint contracts

### `GET /api/tags` — public

```jsonc
{ "data": [ { "id": "tag_ts", "name": "TypeScript", "slug": "typescript", "postCount": 1 } ] }
```

Sorted by `name` ascending. `postCount` counts **published** posts only.

### `POST /api/tags` — ADMIN

Body `{ name: string (2..50) }`. Slug auto-generated via `slugify()`. Duplicate slug → 409 `TAG_EXISTS` (no `-${Date.now()}` suffix fallback here — unlike courses, a duplicate tag is a mistake, not something to silently disambiguate).

### `PATCH /api/tags/{id}` — ADMIN

Body `{ name }`. Regenerates slug. Colliding with another tag's slug → 409 `TAG_EXISTS`.

### `DELETE /api/tags/{id}` — ADMIN

Returns 204. Detaches the tag from every post's `tagIds` without deleting the posts. A post left with zero tags is valid.

### `PATCH /api/categories/{id}` — ADMIN

Body `{ name }`. Regenerates slug. Collision → 409 `CATEGORY_EXISTS`.

### `DELETE /api/categories/{id}` — ADMIN

| Case | Status | Code |
| --- | --- | --- |
| Unused category | 204 | — |
| Referenced by ≥1 course | 409 | `CATEGORY_IN_USE` + `courseCount` |
| Referenced, `?force=true` | 204 | detaches from all courses first |
| Unknown id | 404 | `CATEGORY_NOT_FOUND` |

### `GET /api/courses/slug/{slug}` — public

Same detail projection as `GET /api/courses/{courseId}`, including the chapter filtering and sorting that route already does. Lookup is case-insensitive. Unpublished → 404 for anonymous/USER, 200 for ADMIN.

## Stories

### DOJO-15 — Manage tags (3 pts, High)

> As an editor I want to CRUD tags so that posts can be classified consistently.

- ADMIN creates a tag with `name`; slug is auto-generated and unique.
- `GET /api/tags` is public, sorted by name, includes `postCount` counting published posts only.
- Creating a tag whose slug already exists returns 409 `TAG_EXISTS`.
- `DELETE` removes the tag and strips it from `posts[].tagIds` without deleting posts.
- `PATCH` renames and regenerates the slug; a collision returns 409.
- USER receives 403 on all writes; anonymous receives 401 on writes and 200 on `GET`.
- Name shorter than 2 or longer than 50 characters returns 400.

### DOJO-16 — Category update and delete (3 pts, Medium)

> As an administrator I want to rename and remove categories so that the taxonomy stays clean.

- `PATCH /api/categories/{id}` updates `name`, regenerates `slug`, returns 200.
- `DELETE` returns 409 `CATEGORY_IN_USE` with a `courseCount` when courses reference it.
- `DELETE ?force=true` detaches the category from all courses, then deletes it.
- Both require ADMIN; unknown id returns 404 `CATEGORY_NOT_FOUND`.
- After a forced delete, affected courses have the id removed from `categoryIds` and still resolve correctly in `toListItem`.
- Renaming a category changes its slug, which changes the `?category=` filter value — this is called out in the OpenAPI description as a breaking change for clients.

### DOJO-17 — Advanced course filtering and sorting (5 pts, High)

> As a visitor I want to filter and sort the course catalogue so that I can narrow results to what I want to buy.

- `sort=createdAt|price|title|popularity` and `order=asc|desc`, defaulting to `createdAt` desc.
- `minPrice`, `maxPrice`, `isFree=true`, and repeated `category` params for multi-category OR.
- Invalid `sort` or `order` returns 400 listing the allowed values — no silent fallback.
- `isFree` combined with `minPrice`/`maxPrice` returns 400 `CONFLICTING_FILTERS`.
- Filters combine with `search` using AND semantics.
- Unpublished courses remain excluded for non-admins regardless of filter combination.
- Price sorting places `null` prices last in both ascending and descending order.
- The pre-existing single `?category=` query string behaves exactly as before.

### DOJO-18 — Fetch a course by slug (2 pts, Medium)

> As a front-end developer I want to fetch a course by its slug so that URLs stay human-readable.

- `GET /api/courses/slug/{slug}` returns the same payload as the by-id route, chapter filtering included.
- Unpublished course returns 404 for anonymous and USER, 200 for ADMIN.
- Unknown slug returns 404 `COURSE_NOT_FOUND`.
- Lookup is case-insensitive: `Introduction-To-TypeScript` resolves.
- `proxy.ts` permits the anonymous GET (dedicated proxy test).

## Test plan

`tests/discovery.test.ts` — `resetDb()` in `beforeEach`.

**Tags**
1. Public `GET /api/tags` → 3 tags, name-sorted, `tag_ts.postCount === 1`.
2. ADMIN creates "React" → 201, slug `react`.
3. Duplicate "TypeScript" → 409.
4. ADMIN deletes `tag_ts` → 204; `post_ts_intro.tagIds` no longer contains it; the post still exists.
5. USER create/patch/delete → 403.

**Categories**
6. ADMIN renames `cat_web` → slug updates.
7. Delete `cat_web` (used by 2 courses) → 409 with `courseCount: 2`.
8. Delete `cat_mobile` (unused) → 204.
9. Delete `cat_web?force=true` → 204; both courses have it stripped from `categoryIds`.

**Filtering & sorting**
10. `?sort=price&order=asc` → `course_ts` (29.99) before `course_nextjs` (49.99).
11. `?sort=price&order=asc` with a null-priced course → null last.
12. `?sort=price&order=desc` → null still last.
13. `?sort=title&order=asc` → alphabetical.
14. `?sort=popularity` → `course_ts` (12) before `course_nextjs` (5).
15. `?minPrice=30` → only `course_nextjs`.
16. `?maxPrice=30` → only `course_ts`.
17. `?category=web-development&category=devops` as ADMIN → 3 courses (OR).
18. `?category=web-development&maxPrice=30` → 1 course (AND).
19. `?sort=bogus` → 400 with allowed values in the message.
20. `?isFree=true&minPrice=10` → 400 `CONFLICTING_FILTERS`.
21. **Security:** every filter combination as anonymous never returns `course_draft`.
22. **Regression:** legacy `?category=web-development` returns exactly what it did before.

**Slug lookup**
23. `GET /api/courses/slug/introduction-to-typescript` anonymous → 200.
24. Mixed case → 200.
25. `advanced-devops-pipelines` (unpublished) anonymous → 404, ADMIN → 200.
26. Proxy test: anonymous GET on the slug path is not blocked.

## OpenAPI checklist

Add `/tags` (GET, POST), `/tags/{id}` (PATCH, DELETE), `/categories/{id}` (PATCH, DELETE), `/courses/slug/{slug}` (GET). Extend the `/courses` GET parameter list with `sort`, `order`, `minPrice`, `maxPrice`, `isFree` and document `category` as repeatable. Add a `Tag` schema with `postCount`.

## Dependencies

None inbound. Blocks **EPIC-6** (post filtering by tag needs the tag resource).
