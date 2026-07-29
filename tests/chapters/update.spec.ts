import { test, expect } from '@playwright/test';
import { ChapterController } from '../controllers/ChapterController';
import { SEED_ADMIN, SEED_USER, getUserAccessToken } from '../helpers/oauth';
import { createFreshCourse, createFreshChapter } from '../helpers/fixtures';

// Written against EPIC-1 — Chapters & Curriculum Management (Confluence,
// story DOJO-3, PATCH half). Not implemented yet — expect these to fail
// until the route ships. Every test works against a freshly created
// course/chapter, never the seeded ones.

test.describe('PATCH /api/courses/{courseId}/chapters/{chapterId}', () => {
  test(
    'admin updates title, description, isPublished, isFree and videoUrl',
    { tag: ['@chapters', '@epic-1'] },
    async ({ request }) => {
      //! ARRANGE
      const chapterController = new ChapterController(request);
      const token = await getUserAccessToken(request, SEED_ADMIN);
      const courseId = await createFreshCourse(request, token);
      const chapterId = await createFreshChapter(request, token, courseId);

      //! ACT
      const response = await test.step('patch chapter as admin', async () => {
        return chapterController.update(
          courseId,
          chapterId,
          {
            title: 'Updated Title',
            description: 'Updated description',
            isPublished: true,
            isFree: true,
            videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
          },
          { token, failOnStatusCode: true },
        );
      });

      //! ASSERT
      const json = await response.json();

      await test.step('check that status code = 200', async () => {
        expect(response.status()).toBe(200);
      });

      await test.step('check updated fields', async () => {
        expect(json.title).toBe('Updated Title');
        expect(json.description).toBe('Updated description');
        expect(json.isPublished).toBe(true);
        expect(json.isFree).toBe(true);
        expect(json.videoUrl).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
      });
    },
  );

  test(
    'rejects an empty patch body',
    { tag: ['@chapters', '@epic-1'] },
    async ({ request }) => {
      //! ARRANGE
      const chapterController = new ChapterController(request);
      const token = await getUserAccessToken(request, SEED_ADMIN);
      const courseId = await createFreshCourse(request, token);
      const chapterId = await createFreshChapter(request, token, courseId);

      //! ACT
      const response = await chapterController.update(
        courseId,
        chapterId,
        {},
        { token },
      );

      //! ASSERT
      expect(response.status()).toBe(400);
    },
  );

  test(
    'rejects position updates - reordering has its own endpoint',
    { tag: ['@chapters', '@epic-1'] },
    async ({ request }) => {
      //! ARRANGE
      const chapterController = new ChapterController(request);
      const token = await getUserAccessToken(request, SEED_ADMIN);
      const courseId = await createFreshCourse(request, token);
      const chapterId = await createFreshChapter(request, token, courseId);

      //! ACT
      const response = await chapterController.update(
        courseId,
        chapterId,
        { position: 2 },
        { token },
      );

      //! ASSERT
      expect(response.status()).toBe(400);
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
      const chapterId = await createFreshChapter(request, token, courseId);

      //! ACT
      const response = await chapterController.update(courseId, chapterId, {
        title: 'Anonymous Update',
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
      const chapterId = await createFreshChapter(request, adminToken, courseId);
      const userToken = await getUserAccessToken(request, SEED_USER);

      //! ACT
      const response = await chapterController.update(
        courseId,
        chapterId,
        { title: 'Forbidden Update' },
        { token: userToken },
      );

      //! ASSERT
      expect(response.status()).toBe(403);
    },
  );

  test(
    'returns 404 for an unknown chapter id',
    { tag: ['@chapters', '@epic-1'] },
    async ({ request }) => {
      //! ARRANGE
      const chapterController = new ChapterController(request);
      const token = await getUserAccessToken(request, SEED_ADMIN);
      const courseId = await createFreshCourse(request, token);

      //! ACT
      const response = await chapterController.update(
        courseId,
        'chapter_does_not_exist',
        { title: 'Ghost Chapter' },
        { token },
      );

      //! ASSERT
      expect(response.status()).toBe(404);
    },
  );

  test(
    'returns 404 for an unknown course id',
    { tag: ['@chapters', '@epic-1'] },
    async ({ request }) => {
      //! ARRANGE
      const chapterController = new ChapterController(request);
      const token = await getUserAccessToken(request, SEED_ADMIN);
      const courseId = await createFreshCourse(request, token);
      const chapterId = await createFreshChapter(request, token, courseId);

      //! ACT
      const response = await chapterController.update(
        'course_does_not_exist',
        chapterId,
        { title: 'Misplaced Chapter' },
        { token },
      );

      //! ASSERT
      expect(response.status()).toBe(404);
    },
  );
});
