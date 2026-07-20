# EPIC-1 — Chapters & Curriculum Management

> Prerequisite reading: [`_conventions.md`](_conventions.md)

**Priority:** Highest · **Stories:** 5 · **Points:** 19 · **Labels:** `chapters`, `curriculum`

## Goal

As a course author I want full control over the chapter structure of a course so that I can build and reorder the curriculum without editing seed data.

## Current state

`MockChapter` already exists and chapters are embedded in `MockCourse.chapters`, but there is **no chapter endpoint at all**. Chapters are only reachable as a nested array inside `GET /api/courses/{courseId}`, which already filters unpublished chapters for non-admins and sorts by `position`:

```ts
const chapters = isAdmin ? course.chapters : course.chapters.filter((c) => c.isPublished);
return NextResponse.json({ ...course, chapters: [...chapters].sort((a, b) => a.position - b.position) });
```

There are no mock-db helpers for chapters — `createCourse()` always sets `chapters: []`, so a course created through the API can never gain content.

## Target state

Chapters become a first-class nested resource under `/api/courses/{courseId}/chapters` with their own CRUD, atomic reordering, and a publish gate on the parent course.

## Data model changes

`MockChapter` gains two fields:

```ts
export interface MockChapter {
  id: string;
  title: string;
  description: string | null;   // NEW
  position: number;
  isPublished: boolean;
  isFree: boolean;
  videoUrl: string | null;
  createdAt: Date;              // NEW
  updatedAt: Date;              // NEW
}
```

Seed chapters must be backfilled with `description: null` and dates matching their course.

### New mock-db helpers

```ts
export function listChapters(courseId: string, opts: { includeUnpublished: boolean }): MockChapter[] | undefined;
export function findChapter(courseId: string, chapterId: string): MockChapter | undefined;
export function createChapter(courseId: string, data: { title: string; description?: string | null }): MockChapter | undefined;
export function updateChapter(courseId: string, chapterId: string, data: Partial<MockChapter>): MockChapter | undefined;
export function deleteChapter(courseId: string, chapterId: string): boolean;
export function reorderChapters(courseId: string, items: { id: string; position: number }[]): MockChapter[] | { error: string };
export function publishedChapterCount(courseId: string): number;
export function resetDb(): void;   // see _conventions.md, prerequisite
```

`undefined` return means "course not found" so handlers can distinguish 404-on-course from 404-on-chapter.

## Proxy changes — required

`/api/courses/{courseId}/chapters` does **not** match the current single-segment public-GET regex, so anonymous reads would 401 at the middleware. Widen the matcher:

```ts
pathname.match(/^\/api\/courses\/[^/]+(\/chapters(\/[^/]+)?)?$/)
```

Guard this with a test — it is the single easiest thing to get wrong in this epic.

## Endpoint contracts

### `GET /api/courses/{courseId}/chapters`

Auth: optional (`getAuthUser`). Public for published courses.

```jsonc
// 200
{ "data": [
  { "id": "ch_ts_1", "title": "Getting Started", "description": null,
    "position": 1, "isPublished": true, "isFree": true,
    "videoUrl": "https://www.youtube.com/watch?v=dQw4w9WgXcQ" }
] }
```

| Case | Status | Body |
| --- | --- | --- |
| Published course, anonymous | 200 | published chapters only, `position` asc |
| Published course, ADMIN | 200 | all chapters including unpublished |
| Unpublished course, anonymous/USER | 404 | `COURSE_NOT_FOUND` |
| Unpublished course, ADMIN | 200 | all chapters |
| Unknown `courseId` | 404 | `COURSE_NOT_FOUND` |

### `POST /api/courses/{courseId}/chapters`

Auth: `requireAdmin`. Body: `{ title: string (3..200), description?: string | null }`.

Sets `position = max(existing.position) + 1` (1 when empty), `isPublished: false`, `isFree: false`, `videoUrl: null`.

| Case | Status | Code |
| --- | --- | --- |
| Valid, ADMIN | 201 | — |
| `title` shorter than 3 | 400 | `VALIDATION_ERROR` |
| `title` missing | 400 | `VALIDATION_ERROR` |
| USER token | 403 | `Forbidden` |
| No token | 401 | `Unauthorized` |
| Unknown `courseId` | 404 | `COURSE_NOT_FOUND` |

### `PATCH /api/courses/{courseId}/chapters/{chapterId}`

Auth: `requireAdmin`. Partial body: `title`, `description`, `isPublished`, `isFree`, `videoUrl`.

`position` is **not** accepted here — reordering has its own endpoint. Passing it returns 400 `USE_REORDER_ENDPOINT`.

### `DELETE /api/courses/{courseId}/chapters/{chapterId}`

Auth: `requireAdmin`. Returns **204 with no body**.

Blocked when it would leave a **published** course with zero published chapters → 409 `COURSE_WOULD_HAVE_NO_CONTENT`. Deleting the last chapter of an *unpublished* course is allowed.

After deletion remaining positions are renormalised to a contiguous `1..n`.

### `PUT /api/courses/{courseId}/chapters/reorder`

Auth: `requireAdmin`. Body:

```jsonc
{ "items": [ { "id": "ch_ts_3", "position": 1 }, { "id": "ch_ts_1", "position": 2 } ] }
```

All-or-nothing: validate the whole payload before mutating anything.

| Case | Status | Code |
| --- | --- | --- |
| Valid full reorder | 200 | returns reordered list |
| Chapter id from another course | 400 | `CHAPTER_NOT_IN_COURSE` |
| Duplicate `position` values | 400 | `DUPLICATE_POSITION` |
| Empty `items` array | 400 | `VALIDATION_ERROR` |
| Partial payload (subset of chapters) | 400 | `INCOMPLETE_REORDER` |
| Non-integer / negative position | 400 | `VALIDATION_ERROR` |

Positions are normalised to `1..n` after applying, so a payload of `[10, 20, 30]` yields `[1, 2, 3]`.

## Stories

### DOJO-1 — List chapters of a course (3 pts, Highest)

> As an API consumer I want to GET the chapters of a course so that I can render the curriculum without loading the whole course detail payload.

- Given a published course, when an anonymous user calls `GET /api/courses/course_ts/chapters`, then only `isPublished: true` chapters are returned, sorted by `position` ascending.
- Given the same course, when an ADMIN calls it, then unpublished chapters (e.g. `ch_ts_5`) are included.
- Given an unknown `courseId`, then 404 `COURSE_NOT_FOUND`.
- Given `course_draft` (unpublished), then anonymous gets 404 but ADMIN gets 200.
- Response items expose `id`, `title`, `description`, `position`, `isPublished`, `isFree`, `videoUrl`.
- `proxy.ts` allows the anonymous GET (covered by a dedicated proxy test).

### DOJO-2 — Create a chapter (3 pts, Highest)

> As a course author I want to POST a new chapter so that I can extend a course curriculum.

- Given an ADMIN token and `{ title: "New Chapter" }`, then 201 with the created chapter and `position` = max+1.
- Given `course_draft` (0 chapters), the first created chapter gets `position: 1`.
- Given a USER token, then 403.
- Given no token, then 401.
- Given `{ title: "ab" }`, then 400 with a field-level message.
- New chapters default to `isPublished: false`, `isFree: false`, `videoUrl: null`.
- The parent course's `updatedAt` is bumped.

### DOJO-3 — Update and delete a chapter (5 pts, High)

> As a course author I want to PATCH and DELETE a chapter so that I can correct or remove curriculum items.

- PATCH accepts a partial body of `title`, `description`, `isPublished`, `isFree`, `videoUrl` and returns the updated chapter.
- PATCH with `{}` returns 400 `EMPTY_PATCH` rather than silently succeeding.
- PATCH including `position` returns 400 `USE_REORDER_ENDPOINT`.
- DELETE returns 204 with an empty body; the chapter is gone from subsequent GETs.
- Deleting the last published chapter of a **published** course returns 409 `COURSE_WOULD_HAVE_NO_CONTENT`; the same delete on `course_draft` succeeds.
- After a delete, remaining positions are contiguous `1..n` with no gap.
- Both operations require ADMIN; USER receives 403, anonymous 401.
- Unknown `chapterId` returns 404 `CHAPTER_NOT_FOUND`; unknown `courseId` returns 404 `COURSE_NOT_FOUND`.

### DOJO-4 — Reorder chapters (5 pts, High)

> As a course author I want to reorder chapters in one request so that drag-and-drop in the UI persists atomically.

- Given `{items:[{id,position}]}` covering every chapter, ADMIN gets 200 and the reordered list.
- Given a payload referencing a chapter from another course, then 400 `CHAPTER_NOT_IN_COURSE` **and nothing is changed** — assert the original order still holds afterwards.
- Given duplicate positions, then 400 `DUPLICATE_POSITION`.
- Given a subset of chapters, then 400 `INCOMPLETE_REORDER`.
- Positions are normalised to contiguous `1..n` after the update.
- Reordering a course with 0 or 1 chapters is a no-op returning 200.
- USER receives 403.

### DOJO-5 — Course publish validation (3 pts, High)

> As a platform owner I want publishing blocked for incomplete courses so that learners never see empty paid content.

- Publishing requires all of: `title`, `description`, `imageUrl`, `price`, and ≥1 published chapter.
- Given `course_draft` (no chapters), `PATCH { isPublished: true }` returns 409 `COURSE_NOT_PUBLISHABLE` with a `reasons` array naming each missing item.
- Given a course satisfying every requirement, publishing returns 200.
- Unpublishing (`isPublished: false`) is always allowed and never validated.
- A published course that later loses all published chapters returns `needsAttention: true` in `GET /api/courses/{id}` — it is not auto-unpublished.
- The `reasons` array uses stable machine codes: `MISSING_TITLE`, `MISSING_DESCRIPTION`, `MISSING_IMAGE`, `MISSING_PRICE`, `NO_PUBLISHED_CHAPTERS`.

## Test plan

`tests/chapters.test.ts` — call `resetDb()` in `beforeEach`.

**Happy paths**
1. Anonymous list on `course_ts` → 4 chapters (not 5), positions `[1,2,3,4]`.
2. ADMIN list on `course_ts` → 5 chapters including `ch_ts_5`.
3. ADMIN create on `course_draft` → 201, `position: 1`.
4. ADMIN create on `course_ts` → 201, `position: 6`.
5. ADMIN patch `ch_ts_5` `{isPublished:true}` → 200, then anonymous list returns 5.
6. ADMIN reorder `course_nextjs` reversed → 200, order inverted, positions `[1,2,3]`.
7. ADMIN delete `ch_next_3` → 204, list returns 2 chapters.

**Negative / edge**
8. Auth matrix (all five rows) on POST, PATCH, DELETE, PUT reorder.
9. Create with `title: "ab"` → 400.
10. Patch with `{}` → 400 `EMPTY_PATCH`.
11. Patch with `{position: 2}` → 400 `USE_REORDER_ENDPOINT`.
12. Reorder with a `course_nextjs` chapter id sent to `course_ts` → 400, **and original order intact**.
13. Reorder with duplicate positions → 400.
14. Delete the only published chapter of a published course → 409.
15. Unknown course id and unknown chapter id → distinct 404 codes.
16. Publish `course_draft` → 409 with `reasons` containing `NO_PUBLISHED_CHAPTERS`.

**Proxy test** (`tests/proxy.test.ts`, importing `proxy()` directly)
17. `GET /api/courses/course_ts/chapters` with no header → `NextResponse.next()`, not 401.
18. `POST` to the same path with no header → 401.

## OpenAPI checklist

Add to `src/app/api/docs/openapi.json`: `/courses/{courseId}/chapters` (GET, POST), `/courses/{courseId}/chapters/{chapterId}` (PATCH, DELETE), `/courses/{courseId}/chapters/reorder` (PUT). Add a `Chapter` schema and a `ReorderRequest` schema. Reference `COURSE_NOT_PUBLISHABLE` in the course PATCH responses.

## Dependencies

None inbound. Blocks EPIC-2 (paid chapter gating), EPIC-4 (progress per chapter), EPIC-9 (attachments and video).
