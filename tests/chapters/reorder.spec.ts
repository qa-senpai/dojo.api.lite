import { test, expect, APIRequestContext } from '@playwright/test';
import { ChapterController } from '../controllers/ChapterController';
import { SEED_ADMIN, SEED_USER, getUserAccessToken } from '../helpers/oauth';
import { createFreshCourse, createFreshChapter } from '../helpers/fixtures';

// Written against EPIC-1 — Chapters & Curriculum Management (Confluence,
// story DOJO-4). Not implemented yet — expect these to fail until the route
// ships. Every test works against a freshly created course, never the
// seeded ones.

async function createThreeChapters(
  request: APIRequestContext,
  token: string,
  courseId: string,
) {
  const first = await createFreshChapter(request, token, courseId, 'Chapter 1');
  const second = await createFreshChapter(request, token, courseId, 'Chapter 2');
  const third = await createFreshChapter(request, token, courseId, 'Chapter 3');
  return [first, second, third];
}

test.describe('PUT /api/courses/{courseId}/chapters/reorder', () => {
  test(
    'admin reverses the order of all chapters',
    { tag: ['@chapters', '@epic-1'] },
    async ({ request }) => {
      //! ARRANGE
      const chapterController = new ChapterController(request);
      const token = await getUserAccessToken(request, SEED_ADMIN);
      const courseId = await createFreshCourse(request, token);
      const [first, second, third] = await createThreeChapters(
        request,
        token,
        courseId,
      );

      //! ACT
      const response = await test.step('reorder reversed', async () => {
        return chapterController.reorder(
          courseId,
          [
            { id: first, position: 3 },
            { id: second, position: 2 },
            { id: third, position: 1 },
          ],
          { token, failOnStatusCode: true },
        );
      });

      //! ASSERT
      await test.step('check that status code = 200', async () => {
        expect(response.status()).toBe(200);
      });

      await test.step('check the order is inverted and contiguous', async () => {
        const listResponse = await chapterController.list(courseId, {
          token,
          failOnStatusCode: true,
        });
        const json = await listResponse.json();
        const byId: Record<string, { position: number }> = Object.fromEntries(
          json.data.map((c: { id: string; position: number }) => [c.id, c]),
        );

        expect(byId[third].position).toBe(1);
        expect(byId[second].position).toBe(2);
        expect(byId[first].position).toBe(3);
      });
    },
  );

  test(
    'rejects a chapter id from another course and leaves order untouched',
    { tag: ['@chapters', '@epic-1'] },
    async ({ request }) => {
      //! ARRANGE
      const chapterController = new ChapterController(request);
      const token = await getUserAccessToken(request, SEED_ADMIN);
      const courseId = await createFreshCourse(request, token);
      const [first, second] = await createThreeChapters(request, token, courseId);
      const otherCourseId = await createFreshCourse(request, token);
      const foreignChapterId = await createFreshChapter(
        request,
        token,
        otherCourseId,
      );

      //! ACT
      const response = await chapterController.reorder(
        courseId,
        [
          { id: first, position: 1 },
          { id: second, position: 2 },
          { id: foreignChapterId, position: 3 },
        ],
        { token },
      );

      //! ASSERT
      expect(response.status()).toBe(400);

      const listResponse = await chapterController.list(courseId, {
        token,
        failOnStatusCode: true,
      });
      const json = await listResponse.json();
      const byId: Record<string, { position: number }> = Object.fromEntries(
        json.data.map((c: { id: string; position: number }) => [c.id, c]),
      );
      expect(byId[first].position).toBe(1);
      expect(byId[second].position).toBe(2);
    },
  );

  test(
    'rejects duplicate position values',
    { tag: ['@chapters', '@epic-1'] },
    async ({ request }) => {
      //! ARRANGE
      const chapterController = new ChapterController(request);
      const token = await getUserAccessToken(request, SEED_ADMIN);
      const courseId = await createFreshCourse(request, token);
      const [first, second, third] = await createThreeChapters(
        request,
        token,
        courseId,
      );

      //! ACT
      const response = await chapterController.reorder(
        courseId,
        [
          { id: first, position: 1 },
          { id: second, position: 1 },
          { id: third, position: 3 },
        ],
        { token },
      );

      //! ASSERT
      expect(response.status()).toBe(400);
    },
  );

  test(
    'rejects a partial payload covering only some chapters',
    { tag: ['@chapters', '@epic-1'] },
    async ({ request }) => {
      //! ARRANGE
      const chapterController = new ChapterController(request);
      const token = await getUserAccessToken(request, SEED_ADMIN);
      const courseId = await createFreshCourse(request, token);
      const [first] = await createThreeChapters(request, token, courseId);

      //! ACT
      const response = await chapterController.reorder(
        courseId,
        [{ id: first, position: 1 }],
        { token },
      );

      //! ASSERT
      expect(response.status()).toBe(400);
    },
  );

  test(
    'rejects an empty items array',
    { tag: ['@chapters', '@epic-1'] },
    async ({ request }) => {
      //! ARRANGE
      const chapterController = new ChapterController(request);
      const token = await getUserAccessToken(request, SEED_ADMIN);
      const courseId = await createFreshCourse(request, token);
      await createThreeChapters(request, token, courseId);

      //! ACT
      const response = await chapterController.reorder(courseId, [], { token });

      //! ASSERT
      expect(response.status()).toBe(400);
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
      const [first, second, third] = await createThreeChapters(
        request,
        adminToken,
        courseId,
      );
      const userToken = await getUserAccessToken(request, SEED_USER);

      //! ACT
      const response = await chapterController.reorder(
        courseId,
        [
          { id: first, position: 1 },
          { id: second, position: 2 },
          { id: third, position: 3 },
        ],
        { token: userToken },
      );

      //! ASSERT
      expect(response.status()).toBe(403);
    },
  );
});
