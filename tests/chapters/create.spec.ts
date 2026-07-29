import { test, expect } from '@playwright/test';
import { ChapterController } from '../controllers/ChapterController';
import { Chapter } from '../json-schemas/Chapter';
import { SEED_ADMIN, SEED_USER, getUserAccessToken } from '../helpers/oauth';
import { createFreshCourse } from '../helpers/fixtures';

// Written against EPIC-1 — Chapters & Curriculum Management (Confluence,
// story DOJO-2). Not implemented yet — expect these to fail until the route
// ships. Every test creates its own course so it never mutates the seeded
// courses (course_ts/course_nextjs/course_draft) that other specs assert
// exact chapter counts against.

test.describe('POST /api/courses/{courseId}/chapters', () => {
  test(
    'admin creates the first chapter of a course',
    { tag: ['@chapters', '@epic-1'] },
    async ({ request }) => {
      //! ARRANGE
      const chapterController = new ChapterController(request);
      const token = await getUserAccessToken(request, SEED_ADMIN);
      const courseId = await createFreshCourse(request, token);

      //! ACT
      const response = await test.step('create chapter as admin', async () => {
        return chapterController.create(
          courseId,
          { title: 'Getting Started' },
          { token, failOnStatusCode: true },
        );
      });

      //! ASSERT
      const json = await response.json();

      await test.step('check that status code = 201', async () => {
        expect(response.status()).toBe(201);
      });

      await test.step('check that json matches the documented chapter shape', async () => {
        const result = Chapter.safeParse(json);
        expect(result.success, { message: result.error?.message }).toBeTruthy();
      });

      await test.step('check created chapter defaults', async () => {
        expect(json.title).toBe('Getting Started');
        expect(json.position).toBe(1);
        expect(json.isPublished).toBe(false);
        expect(json.isFree).toBe(false);
        expect(json.videoUrl).toBeNull();
      });
    },
  );

  test(
    'position is max(existing position) + 1 for subsequent chapters',
    { tag: ['@chapters', '@epic-1'] },
    async ({ request }) => {
      //! ARRANGE
      const chapterController = new ChapterController(request);
      const token = await getUserAccessToken(request, SEED_ADMIN);
      const courseId = await createFreshCourse(request, token);
      await chapterController.create(
        courseId,
        { title: 'Chapter 1' },
        { token, failOnStatusCode: true },
      );

      //! ACT
      const response = await chapterController.create(
        courseId,
        { title: 'Chapter 2' },
        { token, failOnStatusCode: true },
      );

      //! ASSERT
      expect((await response.json()).position).toBe(2);
    },
  );

  test(
    'rejects an anonymous request',
    { tag: ['@chapters', '@epic-1'] },
    async ({ request }) => {
      //! ARRANGE
      const chapterController = new ChapterController(request);
      const token = await getUserAccessToken(request, SEED_ADMIN);
      const courseId = await createFreshCourse(request, token);

      //! ACT
      const response = await chapterController.create(courseId, {
        title: 'Anonymous Chapter',
      });

      //! ASSERT
      expect(response.status()).toBe(401);
    },
  );

  test(
    'rejects a non-admin authenticated user',
    { tag: ['@chapters', '@epic-1'] },
    async ({ request }) => {
      //! ARRANGE
      const chapterController = new ChapterController(request);
      const adminToken = await getUserAccessToken(request, SEED_ADMIN);
      const courseId = await createFreshCourse(request, adminToken);
      const userToken = await getUserAccessToken(request, SEED_USER);

      //! ACT
      const response = await chapterController.create(
        courseId,
        { title: 'Forbidden Chapter' },
        { token: userToken },
      );

      //! ASSERT
      expect(response.status()).toBe(403);
    },
  );

  test(
    'rejects a title shorter than the 3 character minimum',
    { tag: ['@chapters', '@epic-1'] },
    async ({ request }) => {
      //! ARRANGE
      const chapterController = new ChapterController(request);
      const token = await getUserAccessToken(request, SEED_ADMIN);
      const courseId = await createFreshCourse(request, token);

      //! ACT
      const response = await chapterController.create(
        courseId,
        { title: 'ab' },
        { token },
      );

      //! ASSERT
      expect(response.status()).toBe(400);
    },
  );

  test(
    'rejects a missing title',
    { tag: ['@chapters', '@epic-1'] },
    async ({ request }) => {
      //! ARRANGE
      const chapterController = new ChapterController(request);
      const token = await getUserAccessToken(request, SEED_ADMIN);
      const courseId = await createFreshCourse(request, token);

      //! ACT
      const response = await chapterController.create(
        courseId,
        {} as unknown as { title: string },
        { token },
      );

      //! ASSERT
      expect(response.status()).toBe(400);
    },
  );

  test(
    'returns 404 for an unknown course id',
    { tag: ['@chapters', '@epic-1'] },
    async ({ request }) => {
      //! ARRANGE
      const chapterController = new ChapterController(request);
      const token = await getUserAccessToken(request, SEED_ADMIN);

      //! ACT
      const response = await chapterController.create(
        'course_does_not_exist',
        { title: 'Orphan Chapter' },
        { token },
      );

      //! ASSERT
      expect(response.status()).toBe(404);
    },
  );
});
