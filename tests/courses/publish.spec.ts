import { test, expect, APIRequestContext } from '@playwright/test';
import { CourseController } from '../controllers/CourseController';
import { ChapterController } from '../controllers/ChapterController';
import { SEED_ADMIN, getUserAccessToken } from '../helpers/oauth';
import { createFreshCourse, createFreshChapter } from '../helpers/fixtures';

// Written against EPIC-1 — Chapters & Curriculum Management (Confluence,
// story DOJO-5, course publish validation). Not implemented yet — expect
// these to fail until the publish gate ships. `course_draft` (seed data)
// already has title/description/imageUrl/price set, so PATCHing it to
// isPublished:true is expected to fail on the chapters requirement alone —
// a rejected PATCH shouldn't mutate it, so it's safe to reuse across runs.

const COURSE_DRAFT = 'course_draft';

async function makePublishableCourse(request: APIRequestContext, token: string) {
  const courseController = new CourseController(request);
  const chapterController = new ChapterController(request);

  const courseId = await createFreshCourse(request, token);
  await courseController.update(
    courseId,
    {
      description: 'A fully described fixture course.',
      imageUrl: 'https://picsum.photos/seed/publishable/800/400',
      price: 19.99,
    },
    { token, failOnStatusCode: true },
  );
  const chapterId = await createFreshChapter(request, token, courseId);
  await chapterController.update(
    courseId,
    chapterId,
    { isPublished: true },
    { token, failOnStatusCode: true },
  );

  return { courseId, chapterId };
}

test.describe('PATCH /api/courses/{courseId} — publish validation', () => {
  test(
    'blocks publishing a course with zero published chapters',
    { tag: ['@courses', '@epic-1'] },
    async ({ request }) => {
      //! ARRANGE
      const courseController = new CourseController(request);
      const token = await getUserAccessToken(request, SEED_ADMIN);

      //! ACT
      const response = await courseController.update(
        COURSE_DRAFT,
        { isPublished: true },
        { token },
      );

      //! ASSERT
      const json = await response.json();

      expect(response.status()).toBe(409);
      expect(json.reasons).toContain('NO_PUBLISHED_CHAPTERS');
    },
  );

  test(
    'publishes a course that satisfies every requirement',
    { tag: ['@courses', '@epic-1'] },
    async ({ request }) => {
      //! ARRANGE
      const courseController = new CourseController(request);
      const token = await getUserAccessToken(request, SEED_ADMIN);
      const { courseId } = await makePublishableCourse(request, token);

      //! ACT
      const response = await courseController.update(
        courseId,
        { isPublished: true },
        { token },
      );

      //! ASSERT
      expect(response.status()).toBe(200);
      expect((await response.json()).isPublished).toBe(true);
    },
  );

  test(
    'unpublishing is always allowed, no validation required',
    { tag: ['@courses', '@epic-1'] },
    async ({ request }) => {
      //! ARRANGE
      const courseController = new CourseController(request);
      const token = await getUserAccessToken(request, SEED_ADMIN);
      const { courseId } = await makePublishableCourse(request, token);
      await courseController.update(
        courseId,
        { isPublished: true },
        { token, failOnStatusCode: true },
      );

      //! ACT
      const response = await courseController.update(
        courseId,
        { isPublished: false },
        { token },
      );

      //! ASSERT
      expect(response.status()).toBe(200);
      expect((await response.json()).isPublished).toBe(false);
    },
  );

  test(
    'a published course losing all published chapters is flagged, not auto-unpublished',
    { tag: ['@courses', '@epic-1'] },
    async ({ request }) => {
      //! ARRANGE
      const courseController = new CourseController(request);
      const chapterController = new ChapterController(request);
      const token = await getUserAccessToken(request, SEED_ADMIN);
      const { courseId, chapterId } = await makePublishableCourse(request, token);
      await courseController.update(
        courseId,
        { isPublished: true },
        { token, failOnStatusCode: true },
      );

      //! ACT
      await chapterController.update(
        courseId,
        chapterId,
        { isPublished: false },
        { token, failOnStatusCode: true },
      );

      //! ASSERT
      const response = await courseController.get(courseId, {
        token,
        failOnStatusCode: true,
      });
      const json = await response.json();

      expect(json.isPublished).toBe(true);
      expect(json.needsAttention).toBe(true);
    },
  );
});
