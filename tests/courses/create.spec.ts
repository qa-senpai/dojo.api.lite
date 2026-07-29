import { test, expect } from '@playwright/test';
import { CourseController } from '../controllers/CourseController';
import { Course } from '../json-schemas/Course';
import { SEED_ADMIN, SEED_USER, getUserAccessToken } from '../helpers/oauth';

test.describe('POST /api/courses', () => {
  test(
    'admin creates a course - response contains the documented course shape',
    { tag: ['@courses', '@smoke'] },
    async ({ request }) => {
      //! ARRANGE
      const courseController = new CourseController(request);
      const token = await getUserAccessToken(request, SEED_ADMIN);
      const title = `Test Course ${Date.now()}`;

      //! ACT
      const response = await test.step('create course as admin', async () => {
        return courseController.create(
          { title },
          { token, failOnStatusCode: true },
        );
      });

      //! ASSERT
      const json = await response.json();

      await test.step('check that status code = 201', async () => {
        expect(response.status()).toBe(201);
      });

      await test.step('check that json corresponds to expected json schema', async () => {
        const result = Course.safeParse(json);
        expect(result.success, { message: result.error?.message }).toBeTruthy();
      });

      await test.step('check created course data', async () => {
        expect(json.title).toBe(title);
        expect(json.slug).toMatch(/^test-course-\d+$/);
        expect(json.isPublished).toBe(false);
      });
    },
  );

  test(
    'rejects an anonymous request',
    { tag: ['@courses'] },
    async ({ request }) => {
      //! ARRANGE
      const courseController = new CourseController(request);

      //! ACT
      const response = await courseController.create({
        title: 'Anonymous Course',
      });

      //! ASSERT
      expect(response.status()).toBe(401);
    },
  );

  test(
    'rejects a non-admin authenticated user',
    { tag: ['@courses'] },
    async ({ request }) => {
      //! ARRANGE
      const courseController = new CourseController(request);
      const token = await getUserAccessToken(request, SEED_USER);

      //! ACT
      const response = await courseController.create(
        { title: 'Forbidden Course' },
        { token },
      );

      //! ASSERT
      expect(response.status()).toBe(403);
    },
  );

  test(
    'rejects a title shorter than the 3 character minimum',
    { tag: ['@courses'] },
    async ({ request }) => {
      //! ARRANGE
      const courseController = new CourseController(request);
      const token = await getUserAccessToken(request, SEED_ADMIN);

      //! ACT
      const response = await courseController.create({ title: 'ab' }, { token });

      //! ASSERT
      expect(response.status()).toBe(400);
      expect((await response.json()).error).toBe(
        'Title must be at least 3 characters',
      );
    },
  );

  test(
    'rejects a missing title',
    { tag: ['@courses'] },
    async ({ request }) => {
      //! ARRANGE
      const courseController = new CourseController(request);
      const token = await getUserAccessToken(request, SEED_ADMIN);

      //! ACT
      const response = await courseController.create(
        {} as unknown as { title: string },
        { token },
      );

      //! ASSERT
      expect(response.status()).toBe(400);
      expect((await response.json()).error).toBe(
        'Title must be at least 3 characters',
      );
    },
  );
});
