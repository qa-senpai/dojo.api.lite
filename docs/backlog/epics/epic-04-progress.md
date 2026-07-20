# EPIC-4 — Learning Progress

> Prerequisite reading: [`_conventions.md`](_conventions.md)

**Priority:** High · **Stories:** 3 · **Points:** 9 · **Labels:** `progress`, `learner`

## Goal

As a learner I want my progress tracked per chapter so that I can resume where I stopped and see completion percentage.

## Current state

Nothing. No progress entity, no per-user state of any kind beyond `refreshTokens`.

## Target state

A per-user, per-chapter completion flag; a derived course-level percentage; and a "continue learning" pointer. Progress is strictly private — it is the first data in this codebase that one user must never read for another, including ADMIN.

## Data model changes

```ts
export interface MockProgress {
  id: string;
  userId: string;
  chapterId: string;
  courseId: string;        // denormalised: avoids scanning every course to find a chapter's parent
  isCompleted: boolean;
  completedAt: Date | null;
  updatedAt: Date;
}

export const progress: MockProgress[] = [];
```

`courseId` is stored redundantly on purpose. Chapters live inside `courses[].chapters`, so resolving chapter → course otherwise means an O(courses × chapters) scan on every progress read.

### New mock-db helpers

```ts
export function upsertProgress(userId: string, chapterId: string, isCompleted: boolean): MockProgress | undefined;
export function findProgress(userId: string, chapterId: string): MockProgress | undefined;
export function courseProgress(userId: string, courseId: string): { completedChapters: number; totalChapters: number; percentage: number };
export function lastTouchedCourse(userId: string): { courseId: string; updatedAt: Date } | undefined;
export function findChapterWithCourse(chapterId: string): { chapter: MockChapter; course: MockCourse } | undefined;
```

`upsertProgress` returns `undefined` when the chapter does not exist, so the handler can 404.

## Privacy rule

**ADMIN has no read access to another user's progress.** This differs from every other epic, where ADMIN sees everything. Progress is personal learning data with no operational reason for admin visibility, and `GET /api/progress/*` takes no `userId` parameter at all — the subject is always `token.sub`. A test must assert that an ADMIN token returns the *admin's own* (empty) progress, not the target user's.

## Percentage rules

- Denominator counts **published chapters only**. An unpublished chapter is invisible to learners and must not depress the percentage.
- A course with zero published chapters returns `percentage: 0` — guard the division explicitly.
- Progress rows for chapters that were later unpublished or deleted are **ignored in the numerator**, not deleted. If the chapter is republished the progress reappears.
- `percentage` is `Math.round((completed / total) * 100)` — an integer, never a float.
- The value is derived on read. Never stored, never cached.

## Proxy changes

`/api/progress/**` is not allowlisted and requires a Bearer token — correct as-is. **No proxy change needed.**

## Endpoint contracts

### `PUT /api/progress/chapters/{chapterId}`

Auth: `requireAuth`. Body: `{ isCompleted: boolean }`.

```jsonc
// 200
{ "chapterId": "ch_ts_2", "courseId": "course_ts",
  "isCompleted": true, "completedAt": "2026-07-20T10:00:00.000Z" }
```

| Case | Status | Code |
| --- | --- | --- |
| Valid, accessible chapter | 200 | — |
| Repeated identical call | 200 | idempotent, one row |
| `isCompleted` missing or non-boolean | 400 | `VALIDATION_ERROR` |
| Paid chapter, no purchase | 402 | `PAYMENT_REQUIRED` |
| Unpublished chapter, USER | 404 | `CHAPTER_NOT_FOUND` |
| Unknown `chapterId` | 404 | `CHAPTER_NOT_FOUND` |
| No token | 401 | `Unauthorized` |
| `client_credentials` token | 403 | `USER_TOKEN_REQUIRED` |

`PUT`, not `POST` — the operation is idempotent by definition and must not create duplicate rows on retry.

Setting `isCompleted: false` keeps the row and nulls `completedAt`.

### `GET /api/progress/courses/{courseId}`

Auth: `requireAuth`. Subject is always the token holder.

```jsonc
// 200
{ "courseId": "course_ts", "completedChapters": 2, "totalChapters": 4,
  "percentage": 50,
  "chapters": [ { "chapterId": "ch_ts_1", "isCompleted": true, "completedAt": "..." } ] }
```

| Case | Status |
| --- | --- |
| Valid | 200 |
| No progress yet | 200, all zeros, `chapters: []` |
| Course with 0 published chapters | 200, `percentage: 0` |
| Unknown `courseId` | 404 `COURSE_NOT_FOUND` |

### `GET /api/progress/continue`

Auth: `requireAuth`.

```jsonc
// 200
{ "data": { "courseId": "course_ts", "courseTitle": "Introduction to TypeScript",
            "chapterId": "ch_ts_3", "chapterTitle": "Interfaces & Types",
            "percentage": 50 } }
// 200 when nothing to continue
{ "data": null }
```

Resolution order: most recently `updatedAt` progress row → its course → the lowest-`position` **published, incomplete** chapter in that course. Fully completed courses are skipped and the next most recent course is tried. When every course is complete, `data: null`.

Returning `200 { data: null }` rather than 404 is deliberate — "nothing to continue" is a normal state for a new user, not an error.

### `GET /api/courses` — extended

For authenticated callers, each list item gains `progress: { completedChapters, totalChapters, percentage }` **only for purchased courses**. Anonymous callers and unpurchased courses omit the key entirely rather than sending zeros, so a client can distinguish "not started" from "not owned".

## Stories

### DOJO-12 — Mark chapter progress (3 pts, High)

> As a learner I want to mark a chapter completed so that my progress is recorded.

- `PUT /api/progress/chapters/{chapterId}` with `{isCompleted: true}` returns 200 with the stored record.
- Progress is scoped to the authenticated user; there is no parameter to address another user.
- An ADMIN token reads and writes only their own progress.
- Marking progress on a paid chapter without a purchase returns 402 `PAYMENT_REQUIRED`.
- Marking progress on a free chapter requires no purchase.
- Repeated identical calls are idempotent — assert `progress.length` stays 1.
- Setting `isCompleted: false` retains the row and sets `completedAt: null`.
- Anonymous calls return 401; `client_credentials` tokens return 403.

### DOJO-13 — Course progress summary (3 pts, High)

> As a learner I want a progress percentage per course so that I can see how much is left.

- `GET /api/progress/courses/{courseId}` returns `completedChapters`, `totalChapters` and an integer `percentage`.
- Only published chapters count towards `totalChapters` — `course_ts` has 5 chapters but `totalChapters` is 4.
- A course with zero published chapters returns `percentage: 0` with no division-by-zero.
- Completing 2 of 4 chapters yields exactly `50`.
- The value is derived on read — no `percentage` field exists in `MockProgress`.
- Progress rows for since-unpublished chapters are excluded from the numerator but not deleted.
- `GET /api/courses` includes `progress` for purchased courses only.

### DOJO-14 — Continue learning (3 pts, Low)

> As a learner I want to resume at the next incomplete chapter so that I do not have to search for my place.

- Returns the most recently touched course plus its lowest-position published incomplete chapter.
- A learner with no progress receives 200 with `data: null`, not 404.
- A fully completed course is skipped in favour of the next most recent incomplete one.
- When all courses are complete, `data: null`.
- The response includes `courseId`, `courseTitle`, `chapterId`, `chapterTitle`, `percentage`.
- Chapters the learner cannot access (paid, unpurchased) are never returned as the next step.

## Test plan

`tests/progress.test.ts` — `resetDb()` in `beforeEach`; USER purchases `course_ts` in setup so paid chapters are reachable.

**Happy paths**
1. Mark `ch_ts_1` complete → 200, `completedAt` set.
2. Course summary → `completedChapters: 1`, `totalChapters: 4`, `percentage: 25`.
3. Mark `ch_ts_2` complete → summary `percentage: 50`.
4. `/continue` → `chapterId: ch_ts_3` (lowest incomplete published).
5. Complete all 4 → `percentage: 100`, `/continue` returns `data: null`.
6. Un-complete `ch_ts_1` → `percentage: 75`, `completedAt: null`.

**Percentage edge cases**
7. `course_draft` (0 published chapters) → `percentage: 0`, no crash.
8. Unpublish `ch_ts_1` after completing it → `totalChapters: 3`, `completedChapters` drops, row still in `progress[]`.
9. New user with no rows → `percentage: 0`, `chapters: []`, status 200.

**Privacy**
10. USER completes a chapter; ADMIN calls `GET /api/progress/courses/course_ts` → ADMIN's own zeros, **not** the user's 50%.
11. No endpoint accepts a `userId` parameter — assert a passed `?userId=` is ignored, not honoured.

**Negative / edge**
12. Mark progress on `ch_ts_2` without purchasing → 402.
13. Mark progress on unpublished `ch_ts_5` as USER → 404.
14. Unknown `chapterId` → 404.
15. `{isCompleted: "yes"}` → 400.
16. Idempotency: same PUT ×3 → `progress.length === 1`.
17. Auth matrix on all three endpoints.
18. `client_credentials` token → 403 on all three.

## OpenAPI checklist

Add `/progress/chapters/{chapterId}` (PUT), `/progress/courses/{courseId}` (GET), `/progress/continue` (GET). Add `Progress` and `CourseProgress` schemas. Document that `data: null` is a 200, not a 404. Extend the course list item schema with the optional `progress` object.

## Dependencies

Depends on **EPIC-1** (chapters must be addressable) and **EPIC-2** (access check before recording progress on paid content).
