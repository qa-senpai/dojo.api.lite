import { test, expect } from '@playwright/test';
import { ChapterController } from '../controllers/ChapterController';
import { Chapter } from '../json-schemas/Chapter';
import { SEED_ADMIN, SEED_USER, getUserAccessToken } from '../helpers/oauth';

// Written against EPIC-1 — Chapters & Curriculum Management (Confluence,
// story DOJO-1). The chapters endpoints don't exist in this trimmed-down API
// yet, so every test here is expected to fail (404/401 from the catch-all)
// until the feature ships.

// Matches the seed data in src/lib/sqlite.ts.
const COURSE_TS = 'course_ts';
const COURSE_NEXTJS = 'course_nextjs';
const COURSE_DRAFT = 'course_draft';
const UNPUBLISHED_CHAPTER_ID = 'ch_ts_5';

test.describe('GET /api/courses/{courseId}/chapters', () => {
  test(
    'anonymous request sees only published chapters, sorted by position',
    { tag: ['@chapters', '@epic-1'] },
    async ({ request }) => {
      //! ARRANGE
      const chapterController = new ChapterController(request);

      //! ACT
      const response = await chapterController.list(COURSE_TS);

      //! ASSERT
      const json = await response.json();

      expect(response.status()).toBe(200);

      const ids = json.data.map((c: { id: string }) => c.id);
      expect(ids).not.toContain(UNPUBLISHED_CHAPTER_ID);
      expect(json.data).toHaveLength(4);

      const positions = json.data.map((c: { position: number }) => c.position);
      expect(positions).toEqual([...positions].sort((a, b) => a - b));
    },
  );

  test(
    'admin request includes unpublished chapters',
    { tag: ['@chapters', '@epic-1'] },
    async ({ request }) => {
      //! ARRANGE
      const chapterController = new ChapterController(request);
      const token = await getUserAccessToken(request, SEED_ADMIN);

      //! ACT
      const response = await chapterController.list(COURSE_TS, { token });

      //! ASSERT
      const json = await response.json();

      expect(response.status()).toBe(200);
      expect(json.data).toHaveLength(5);

      const ids = json.data.map((c: { id: string }) => c.id);
      expect(ids).toContain(UNPUBLISHED_CHAPTER_ID);
    },
  );

  test(
    'response items match the documented chapter shape',
    { tag: ['@chapters', '@epic-1'] },
    async ({ request }) => {
      //! ARRANGE
      const chapterController = new ChapterController(request);
      const token = await getUserAccessToken(request, SEED_ADMIN);

      //! ACT
      const response = await chapterController.list(COURSE_NEXTJS, { token });

      //! ASSERT
      const json = await response.json();

      for (const chapter of json.data) {
        const result = Chapter.safeParse(chapter);
        expect(result.success, { message: result.error?.message }).toBeTruthy();
      }
    },
  );

  test(
    'returns 404 for an unknown course id',
    { tag: ['@chapters', '@epic-1'] },
    async ({ request }) => {
      //! ARRANGE
      const chapterController = new ChapterController(request);

      //! ACT
      const response = await chapterController.list('course_does_not_exist');

      //! ASSERT
      expect(response.status()).toBe(404);
    },
  );

  test(
    'unpublished course: anonymous gets 404, admin gets 200',
    { tag: ['@chapters', '@epic-1'] },
    async ({ request }) => {
      //! ARRANGE
      const chapterController = new ChapterController(request);
      const token = await getUserAccessToken(request, SEED_ADMIN);

      //! ACT
      const anonymousResponse = await chapterController.list(COURSE_DRAFT);
      const adminResponse = await chapterController.list(COURSE_DRAFT, { token });

      //! ASSERT
      expect(anonymousResponse.status()).toBe(404);
      expect(adminResponse.status()).toBe(200);
    },
  );

  test(
    'non-admin authenticated user is treated like an anonymous reader',
    { tag: ['@chapters', '@epic-1'] },
    async ({ request }) => {
      //! ARRANGE
      const chapterController = new ChapterController(request);
      const token = await getUserAccessToken(request, SEED_USER);

      //! ACT
      const response = await chapterController.list(COURSE_TS, { token });

      //! ASSERT
      const json = await response.json();
      const ids = json.data.map((c: { id: string }) => c.id);

      expect(response.status()).toBe(200);
      expect(ids).not.toContain(UNPUBLISHED_CHAPTER_ID);
    },
  );
});
