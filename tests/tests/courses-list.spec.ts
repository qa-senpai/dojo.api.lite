import { test, expect } from '@playwright/test';
import { CourseController } from '../app/controllers/CourseController';
import { SEED_ADMIN, SEED_USER, loginPassword } from '../app/helpers/oauth';

test.describe('GET /api/courses', () => {
  test(
    'anonymous caller sees only published courses',
    { tag: ['@courses', '@smoke'] },
    async ({ request }) => {
      //! ARRANGE
      const courseController = new CourseController(request);

      //! ACT
      const response = await test.step('list courses with no Authorization header', async () => {
        return courseController.list();
      });

      //! ASSERT
      const json = await response.json();

      await test.step('check that status code = 200', async () => {
        expect(response.status()).toBe(200);
      });

      await test.step('check the pagination envelope shape', async () => {
        expect.soft(json.pagination.page).toBe(1);
        expect.soft(json.pagination.limit).toBe(20);
        expect.soft(json.pagination.totalPages).toBe(
          Math.ceil(json.pagination.total / json.pagination.limit),
        );
      });

      await test.step('check that every returned course is published', async () => {
        expect(Array.isArray(json.data)).toBeTruthy();
        for (const course of json.data) {
          expect.soft(course.isPublished).toBe(true);
        }
        expect(json.data.some((c: { id: string }) => c.id === 'course_draft')).toBe(
          false,
        );
      });
    },
  );

  test(
    'a USER access token does not unlock unpublished courses',
    { tag: ['@courses'] },
    async ({ request }) => {
      //! ARRANGE
      const courseController = new CourseController(request);
      const { access_token } = await loginPassword(
        request,
        SEED_USER.email,
        SEED_USER.password,
      );

      //! ACT
      const response = await test.step('list courses as a USER', async () => {
        return courseController.list(undefined, { accessToken: access_token });
      });

      //! ASSERT
      const json = await response.json();

      await test.step('check that status code = 200', async () => {
        expect(response.status()).toBe(200);
      });

      await test.step('check that the draft course is still hidden', async () => {
        expect(json.data.some((c: { id: string }) => c.id === 'course_draft')).toBe(
          false,
        );
      });
    },
  );

  test(
    'an ADMIN access token unlocks unpublished courses too',
    { tag: ['@courses'] },
    async ({ request }) => {
      //! ARRANGE
      const courseController = new CourseController(request);
      const { access_token } = await loginPassword(
        request,
        SEED_ADMIN.email,
        SEED_ADMIN.password,
      );

      //! ACT
      const [anonymousResponse, adminResponse] = await test.step(
        'list courses anonymously and as an ADMIN',
        async () => {
          return Promise.all([
            courseController.list(),
            courseController.list(undefined, { accessToken: access_token }),
          ]);
        },
      );

      //! ASSERT
      const anonymousJson = await anonymousResponse.json();
      const adminJson = await adminResponse.json();

      await test.step('check that status code = 200', async () => {
        expect(anonymousResponse.status()).toBe(200);
        expect(adminResponse.status()).toBe(200);
      });

      await test.step('check that the ADMIN sees the draft course and more total results', async () => {
        expect(
          adminJson.data.some((c: { id: string }) => c.id === 'course_draft'),
        ).toBe(true);
        expect(adminJson.pagination.total).toBeGreaterThan(
          anonymousJson.pagination.total,
        );
      });
    },
  );

  test(
    'pagination envelope respects a custom limit and clamps values above the max',
    { tag: ['@courses'] },
    async ({ request }) => {
      //! ARRANGE
      const courseController = new CourseController(request);

      //! ACT
      const limitedResponse = await test.step('list courses with limit=1', async () => {
        return courseController.list({ limit: 1 });
      });
      const oversizedResponse = await test.step('list courses with limit=999', async () => {
        return courseController.list({ limit: 999 });
      });

      //! ASSERT
      const limitedJson = await limitedResponse.json();
      const oversizedJson = await oversizedResponse.json();

      await test.step('check that status code = 200', async () => {
        expect(limitedResponse.status()).toBe(200);
        expect(oversizedResponse.status()).toBe(200);
      });

      await test.step('check that limit=1 returns exactly one course', async () => {
        expect(limitedJson.pagination.limit).toBe(1);
        expect(limitedJson.data.length).toBe(1);
      });

      await test.step('check that limit=999 is clamped to the documented max of 50', async () => {
        expect(oversizedJson.pagination.limit).toBe(50);
      });
    },
  );
});
