import { test, expect } from '@playwright/test';
import { ChapterController } from '../controllers/ChapterController';
import { CourseController } from '../controllers/CourseController';
import { SEED_ADMIN, SEED_USER, getUserAccessToken } from '../helpers/oauth';
import { createFreshCourse, createFreshChapter } from '../helpers/fixtures';

// Written against EPIC-1 — Chapters & Curriculum Management (Confluence,
// story DOJO-3, DELETE half). Not implemented yet — expect these to fail
// until the route ships. Every test works against a freshly created
// course/chapter, never the seeded ones.

test.describe('DELETE /api/courses/{courseId}/chapters/{chapterId}', () => {
  test(
    'admin deletes a chapter - 204 with no body, remaining positions renormalized',
    { tag: ['@chapters', '@epic-1'] },
    async ({ request }) => {
      //! ARRANGE
      const chapterController = new ChapterController(request);
      const token = await getUserAccessToken(request, SEED_ADMIN);
      const courseId = await createFreshCourse(request, token);
      const first = await createFreshChapter(request, token, courseId, 'Chapter 1');
      const middle = await createFreshChapter(request, token, courseId, 'Chapter 2');
      const last = await createFreshChapter(request, token, courseId, 'Chapter 3');

      //! ACT
      const response = await test.step('delete the middle chapter', async () => {
        return chapterController.delete(courseId, middle, {
          token,
          failOnStatusCode: true,
        });
      });

      //! ASSERT
      await test.step('check that status code = 204 with no body', async () => {
        expect(response.status()).toBe(204);
        expect(await response.text()).toBe('');
      });

      await test.step('check remaining chapters are gone/renormalized', async () => {
        const listResponse = await chapterController.list(courseId, {
          token,
          failOnStatusCode: true,
        });
        const json = await listResponse.json();
        const byId: Record<string, { position: number }> = Object.fromEntries(
          json.data.map((c: { id: string; position: number }) => [c.id, c]),
        );

        expect(byId[middle]).toBeUndefined();
        expect(byId[first].position).toBe(1);
        expect(byId[last].position).toBe(2);
      });
    },
  );

  test(
    'deleting the only chapter of an unpublished course is allowed',
    { tag: ['@chapters', '@epic-1'] },
    async ({ request }) => {
      //! ARRANGE
      const chapterController = new ChapterController(request);
      const token = await getUserAccessToken(request, SEED_ADMIN);
      const courseId = await createFreshCourse(request, token);
      const chapterId = await createFreshChapter(request, token, courseId);

      //! ACT
      const response = await chapterController.delete(courseId, chapterId, {
        token,
      });

      //! ASSERT
      expect(response.status()).toBe(204);
    },
  );

  test(
    'blocks deleting the only published chapter of a published course',
    { tag: ['@chapters', '@epic-1'] },
    async ({ request }) => {
      //! ARRANGE
      const chapterController = new ChapterController(request);
      const courseController = new CourseController(request);
      const token = await getUserAccessToken(request, SEED_ADMIN);
      const courseId = await createFreshCourse(request, token);
      const chapterId = await createFreshChapter(request, token, courseId);

      await courseController.update(
        courseId,
        {
          description: 'A course with real content.',
          imageUrl: 'https://picsum.photos/seed/fixture/800/400',
          price: 9.99,
        },
        { token, failOnStatusCode: true },
      );
      await chapterController.update(
        courseId,
        chapterId,
        { isPublished: true },
        { token, failOnStatusCode: true },
      );
      await courseController.update(
        courseId,
        { isPublished: true },
        { token, failOnStatusCode: true },
      );

      //! ACT
      const response = await chapterController.delete(courseId, chapterId, {
        token,
      });

      //! ASSERT
      expect(response.status()).toBe(409);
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
      const response = await chapterController.delete(courseId, chapterId);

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
      const response = await chapterController.delete(courseId, chapterId, {
        token: userToken,
      });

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
      const response = await chapterController.delete(
        courseId,
        'chapter_does_not_exist',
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
      const response = await chapterController.delete(
        'course_does_not_exist',
        chapterId,
        { token },
      );

      //! ASSERT
      expect(response.status()).toBe(404);
    },
  );
});
