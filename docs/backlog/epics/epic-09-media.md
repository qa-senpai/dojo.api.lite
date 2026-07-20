# EPIC-9 — Media, Uploads & Attachments

> Prerequisite reading: [`_conventions.md`](_conventions.md)

**Priority:** Medium · **Stories:** 3 · **Points:** 13 · **Labels:** `media`, `uploads`, `attachments`

## Goal

As a course author I want to attach files and video to courses so that learners get complete material.

## Current state

- `MockCourse.imageUrl` and `MockChapter.videoUrl` are plain nullable strings. Nothing validates them — `PATCH /api/courses/{courseId}` passes `values` straight into `Object.assign(course, rest)`, so `imageUrl: "not-a-url"` or `imageUrl: 12345` is stored as-is.
- Seeded images point at `picsum.photos`, seeded videos at a YouTube watch URL. Both are external and unverified.
- There is no upload endpoint, no attachment entity, and no file handling anywhere in the codebase.

## Target state

An upload endpoint that stores file **metadata** (not bytes on disk), an attachment resource linking uploads to courses and chapters, and YouTube URL normalisation.

## Storage decision — read before implementing

**No bytes are written to disk.** This is a teaching build with an in-memory store that resets on restart; a real filesystem would be the only durable thing in the process and would drift from the data referencing it.

`POST /api/upload` therefore:
1. Reads the multipart body to get `size` and `mimeType`.
2. Validates type and size.
3. **Discards the bytes** and stores a `MockUpload` record with a synthetic `url`.

`url` is `https://cdn.dojo.example/uploads/{id}/{filename}` — a stable, obviously-fake host. It must **not** be a `localhost` path that looks fetchable, or clients will try to GET it and file bugs.

This is the single most important thing to state in the OpenAPI description for this endpoint, and a comment at the top of the handler.

## Data model changes

```ts
export interface MockUpload {
  id: string;
  filename: string;         // sanitised
  mimeType: string;
  size: number;             // bytes
  url: string;              // synthetic
  uploadedBy: string;       // userId
  createdAt: Date;
}

export interface MockAttachment {
  id: string;
  uploadId: string;
  courseId: string;
  chapterId: string | null; // null = course-level
  name: string;             // display name, defaults to filename
  isFree: boolean;          // mirrors chapter gating
  createdAt: Date;
}

export const uploads: MockUpload[] = [];
export const attachments: MockAttachment[] = [];
```

### New mock-db helpers

```ts
export function createUpload(data: Omit<MockUpload, 'id' | 'url' | 'createdAt'>): MockUpload;
export function findUpload(id: string): MockUpload | undefined;
export function createAttachment(data: { uploadId: string; courseId: string; chapterId?: string | null; name?: string; isFree?: boolean }): MockAttachment | undefined;
export function listAttachments(courseId: string, chapterId?: string | null): (MockAttachment & { url: string; size: number; mimeType: string })[];
export function deleteAttachment(id: string): boolean;
export function findAttachment(id: string): MockAttachment | undefined;
```

## Upload validation rules

| Rule | Value | Failure |
| --- | --- | --- |
| Allowed MIME types | `image/png`, `image/jpeg`, `image/webp`, `application/pdf` | 415 `UNSUPPORTED_MEDIA_TYPE` |
| Max size | 5 MB (`5 * 1024 * 1024`) | 413 `PAYLOAD_TOO_LARGE` |
| Field name | `file` | 400 `VALIDATION_ERROR` |
| Files per request | exactly 1 | 400 `TOO_MANY_FILES` |
| Empty file (0 bytes) | — | 400 `EMPTY_FILE` |

**Trust the sniffed type, not the client's `Content-Type`.** A caller can label a `.exe` as `image/png`. Read the first bytes and check the magic number:

| Type | Magic bytes |
| --- | --- |
| PNG | `89 50 4E 47` |
| JPEG | `FF D8 FF` |
| WebP | `52 49 46 46` … `57 45 42 50` at offset 8 |
| PDF | `25 50 44 46` |

A mismatch between declared and sniffed type → 415 `MIME_TYPE_MISMATCH`. This is the security test that matters in this epic.

**Filename sanitisation:** strip path separators and traversal sequences. `../../etc/passwd` becomes `etcpasswd`. Even with no disk writes, the filename lands in a URL, and the habit of sanitising it belongs in the teaching example.

## YouTube URL handling

Accepted forms, all resolving to the same 11-character id:

```
https://www.youtube.com/watch?v=dQw4w9WgXcQ
https://youtu.be/dQw4w9WgXcQ
https://www.youtube.com/embed/dQw4w9WgXcQ
https://m.youtube.com/watch?v=dQw4w9WgXcQ
https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s     → id only, params dropped
```

Rejected → 400 `INVALID_YOUTUBE_URL`: any other host, a missing/short/long id, `javascript:` and `data:` schemes, and a bare id with no URL.

Metadata comes from YouTube's public oEmbed endpoint (`https://www.youtube.com/oembed?url=...&format=json`) — no API key needed. **oEmbed returns `title`, `author_name` and `thumbnail_url` but not `duration`.** Duration requires the YouTube Data API and a key, which this build does not have, so `duration` is `null` and documented as such. Do not promise a field the implementation cannot deliver.

Network calls must be mocked in tests — no test may hit youtube.com. An unreachable upstream → 502 `UPSTREAM_UNAVAILABLE`, and crucially **a chapter update carrying a video URL must not fail because oEmbed is down**: store the extracted id, leave metadata null, succeed.

## Proxy changes — required

`GET /api/courses/{courseId}/attachments` is multi-segment and will 401 anonymously under the current regex. It must be publicly readable for free attachments on published courses. Fold it into the EPIC-1 matcher widening:

```ts
pathname.match(/^\/api\/courses\/[^/]+\/(chapters|attachments)(\/[^/]+)?$/)
```

`/api/upload` and `/api/youtube-videos` stay protected.

## Endpoint contracts

### `POST /api/upload` — ADMIN + `write` scope

`multipart/form-data`, field `file`.

```jsonc
// 201
{ "id": "upl_1001", "filename": "cover.png", "mimeType": "image/png",
  "size": 20480, "url": "https://cdn.dojo.example/uploads/upl_1001/cover.png",
  "createdAt": "..." }
```

Parse with the native `await req.formData()` — no `multer`, no extra dependency. Note that Jest tests must construct a real `FormData` with a `Blob`/`File`; `jsdom` is not in play since `testEnvironment` is `node`, and Node 18+ provides both globally.

### `POST /api/courses/{courseId}/attachments` — ADMIN

Body `{ uploadId, chapterId?, name?, isFree? }`.

| Case | Status | Code |
| --- | --- | --- |
| Valid | 201 | — |
| Unknown `uploadId` | 400 | `UPLOAD_NOT_FOUND` |
| Unknown `courseId` | 404 | `COURSE_NOT_FOUND` |
| `chapterId` not in this course | 400 | `CHAPTER_NOT_IN_COURSE` |
| Same `uploadId` already attached to this course | 409 | `ALREADY_ATTACHED` |

### `GET /api/courses/{courseId}/attachments` — optional auth

Query `?chapterId=` filters to one chapter. Gating mirrors EPIC-2 exactly:

| Attachment | Caller | `url` |
| --- | --- | --- |
| `isFree: true` | anyone | present |
| `isFree: false` | no purchase | **omitted**, item still listed with `locked: true` |
| `isFree: false` | purchased | present |
| `isFree: false` | ADMIN | present |

Listing locked attachments with `locked: true` but no `url` is deliberate — learners should see what they would get by buying, without getting it.

### `DELETE /api/attachments/{id}` — ADMIN

204. Removes the link; the `MockUpload` record survives and can be reattached.

### `POST /api/youtube-videos` — ADMIN

Body `{ url }`.

```jsonc
// 200
{ "videoId": "dQw4w9WgXcQ", "title": "...", "author": "...",
  "thumbnailUrl": "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
  "duration": null }
```

## Stories

### DOJO-34 — File upload endpoint (5 pts, Medium)

> As a course author I want to upload images and documents so that courses have cover art and materials.

- `POST /api/upload` accepts `multipart/form-data` with a single `file` field.
- Allowed types are PNG, JPEG, WebP and PDF; anything else returns 415 `UNSUPPORTED_MEDIA_TYPE`.
- The **sniffed** magic number must match the declared MIME type; a mismatch returns 415 `MIME_TYPE_MISMATCH`.
- Files over 5 MB return 413 `PAYLOAD_TOO_LARGE`; 0-byte files return 400 `EMPTY_FILE`.
- Success returns 201 with `id`, `url`, `filename`, `mimeType`, `size`.
- Filenames are sanitised — path separators and `..` are stripped.
- Requires ADMIN and the `write` scope (EPIC-8 / DOJO-32).
- **No bytes are persisted** — asserted by a test that uploads twice and sees no growth in memory footprint beyond the metadata records.

### DOJO-35 — Course and chapter attachments (3 pts, Medium)

> As a learner I want downloadable materials so that I can follow along offline.

- `POST /api/courses/{courseId}/attachments` links an upload to a course, optionally scoped to a chapter.
- `GET` returns attachments with `name`, `url`, `size`, `mimeType`, `createdAt`.
- Paid attachments follow EPIC-2 access rules: locked items appear with `locked: true` and **no `url` key**.
- `DELETE /api/attachments/{id}` removes the link and requires ADMIN; the upload record survives.
- An unknown `uploadId` returns 400 `UPLOAD_NOT_FOUND`; a `chapterId` from another course returns 400 `CHAPTER_NOT_IN_COURSE`.
- Attaching the same upload to the same course twice returns 409 `ALREADY_ATTACHED`.
- `proxy.ts` permits the anonymous GET.

### DOJO-36 — YouTube video metadata (5 pts, Low)

> As a course author I want a pasted YouTube URL validated and enriched so that chapter video data is reliable.

- `POST /api/youtube-videos` accepts a `url`, extracts the 11-character id and returns `title`, `author`, `thumbnailUrl`.
- `duration` is always `null` — oEmbed does not expose it and this build has no Data API key. Documented, not faked.
- Supported forms: `youtube.com/watch?v=`, `youtu.be/`, `/embed/`, `m.youtube.com`, and URLs with extra query params.
- Malformed URLs, non-YouTube hosts, and `javascript:`/`data:` schemes return 400 `INVALID_YOUTUBE_URL`.
- The resolved `videoId` is stored on the chapter so the original URL format does not matter downstream.
- An unreachable upstream returns 502 `UPSTREAM_UNAVAILABLE` from this endpoint, but a **chapter update carrying a video URL still succeeds** with null metadata.
- All tests mock the network — none reach youtube.com.

## Test plan

`tests/media.test.ts` — `resetDb()` in `beforeEach`; mock `global.fetch` for oEmbed.

**Upload**
1. ADMIN uploads a valid PNG (real magic bytes) → 201, synthetic `url`.
2. Uploaded PDF → 201.
3. `text/plain` → 415 `UNSUPPORTED_MEDIA_TYPE`.
4. **Spoof:** bytes are a PE executable, declared `image/png` → 415 `MIME_TYPE_MISMATCH`.
5. 6 MB buffer → 413.
6. 0-byte file → 400 `EMPTY_FILE`.
7. Two files in one request → 400 `TOO_MANY_FILES`.
8. Missing `file` field → 400.
9. Filename `../../etc/passwd.png` → sanitised in both `filename` and `url`.
10. USER → 403; anonymous → 401.
11. Token with `?scope=read` → 403 `INSUFFICIENT_SCOPE`.

**Attachments**
12. ADMIN attaches an upload to `course_ts` → 201.
13. Anonymous GET on a published course → free attachments with `url`.
14. Anonymous GET → paid attachment has `locked: true` and **no `url` key**.
15. USER with a purchase → `url` present.
16. ADMIN → `url` present without purchasing.
17. Attach with unknown `uploadId` → 400.
18. Attach with a `course_nextjs` chapter id to `course_ts` → 400 `CHAPTER_NOT_IN_COURSE`.
19. Attach the same upload twice → 409.
20. `?chapterId=` filters correctly.
21. DELETE → 204; the upload record still resolves via `findUpload`.
22. Proxy test: anonymous GET on the attachments path is not blocked.

**YouTube**
23. All five accepted URL forms → same `videoId`.
24. URL with `&t=42s` → id only.
25. `https://vimeo.com/123` → 400.
26. `javascript:alert(1)` → 400.
27. Bare `dQw4w9WgXcQ` with no URL → 400.
28. 10-char and 12-char ids → 400.
29. Mocked oEmbed 200 → title and thumbnail populated, `duration: null`.
30. Mocked oEmbed network error → 502 `UPSTREAM_UNAVAILABLE`.
31. Chapter PATCH with a video URL while oEmbed is down → **200**, `videoUrl` stored, metadata null.
32. Assert `global.fetch` was called with a `youtube.com/oembed` URL and never with anything else.

## OpenAPI checklist

Add `/upload` (POST, `multipart/form-data` request body), `/courses/{courseId}/attachments` (GET, POST), `/attachments/{id}` (DELETE), `/youtube-videos` (POST). Add `Upload` and `Attachment` schemas. **State in the `/upload` description that file bytes are discarded and the URL is synthetic**, and in `/youtube-videos` that `duration` is always null in this build.

## Dependencies

Depends on **EPIC-1** (chapter-scoped attachments and the video field) and **EPIC-2** (paid attachment gating reuses `hasAccess`). The `write` scope requirement depends on **EPIC-8 / DOJO-32**.
