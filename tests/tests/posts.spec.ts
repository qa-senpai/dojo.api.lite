import { test, expect } from '@playwright/test';
import { PostController } from '../app/controllers/PostController';
import { SEED_ADMIN, SEED_USER, loginPassword } from '../app/helpers/oauth';

test.describe('GET /api/posts', () => {
  test(
    'anonymous caller sees only published posts',
    { tag: ['@posts', '@smoke'] },
    async ({ request }) => {
      //! ARRANGE
      const postController = new PostController(request);

      //! ACT
      const response = await test.step('list posts with no Authorization header', async () => {
        return postController.list();
      });

      //! ASSERT
      const json = await response.json();

      await test.step('check that status code = 200', async () => {
        expect(response.status()).toBe(200);
      });

      await test.step('check that every returned post is published', async () => {
        expect(Array.isArray(json)).toBeTruthy();
        for (const post of json) {
          expect.soft(post.isPublished).toBe(true);
        }
      });

      await test.step('check that the seeded published post is present', async () => {
        expect(json.some((p: { id: string }) => p.id === 'post_ts_intro')).toBe(
          true,
        );
      });
    },
  );

  test(
    'a draft post never appears in the public list, not even for an ADMIN caller',
    { tag: ['@posts'] },
    async ({ request }) => {
      //! ARRANGE
      const postController = new PostController(request);
      const { access_token } = await loginPassword(
        request,
        SEED_ADMIN.email,
        SEED_ADMIN.password,
      );
      const draftTitle = `Draft Post ${Date.now()}`;

      //! ACT
      const createResponse = await test.step('create a draft post as ADMIN', async () => {
        return postController.create(
          { title: draftTitle },
          { accessToken: access_token, failOnStatusCode: true },
        );
      });
      const created = await createResponse.json();

      const [anonymousResponse, adminResponse] = await test.step(
        'list posts anonymously and as an ADMIN',
        async () => {
          return Promise.all([
            postController.list(),
            postController.list({ accessToken: access_token }),
          ]);
        },
      );

      //! ASSERT
      // Unlike GET /api/courses, listPosts() (src/lib/mock-db.ts) always
      // filters to isPublished posts regardless of caller — there is no
      // admin-sees-drafts path for posts, so both listings below must
      // exclude the draft just created.
      const anonymousJson = await anonymousResponse.json();
      const adminJson = await adminResponse.json();

      await test.step('check that the created post is a draft', async () => {
        expect(created.isPublished).toBe(false);
      });

      await test.step('check that the draft is hidden from the anonymous listing', async () => {
        expect(
          anonymousJson.some((p: { id: string }) => p.id === created.id),
        ).toBe(false);
      });

      await test.step('check that the draft is hidden from the ADMIN listing too', async () => {
        expect(adminJson.some((p: { id: string }) => p.id === created.id)).toBe(
          false,
        );
      });
    },
  );
});

test.describe('POST /api/posts', () => {
  test(
    'a request with no Authorization header is rejected with 401',
    { tag: ['@posts'] },
    async ({ request }) => {
      //! ARRANGE
      const postController = new PostController(request);

      //! ACT
      const response = await test.step('create a post with no Authorization header', async () => {
        return postController.create({ title: `Test Post ${Date.now()}` });
      });

      //! ASSERT
      const json = await response.json();

      await test.step('check that status code = 401', async () => {
        expect(response.status()).toBe(401);
      });

      await test.step('check the error body shape', async () => {
        expect(json.error).toBeTruthy();
      });
    },
  );

  test(
    'a USER access token is rejected with 403, not 401',
    { tag: ['@posts'] },
    async ({ request }) => {
      //! ARRANGE
      const postController = new PostController(request);
      const { access_token } = await loginPassword(
        request,
        SEED_USER.email,
        SEED_USER.password,
      );

      //! ACT
      const response = await test.step('create a post as a USER', async () => {
        return postController.create(
          { title: `Test Post ${Date.now()}` },
          { accessToken: access_token },
        );
      });

      //! ASSERT
      await test.step('check that status code = 403 (Forbidden, since the token is valid but the role is wrong)', async () => {
        expect(response.status()).toBe(403);
      });
    },
  );

  test(
    'an ADMIN can create a post that starts as an unpublished draft with a derived slug',
    { tag: ['@posts', '@smoke'] },
    async ({ request }) => {
      //! ARRANGE
      const postController = new PostController(request);
      const { access_token } = await loginPassword(
        request,
        SEED_ADMIN.email,
        SEED_ADMIN.password,
      );
      const title = `Test Post ${Date.now()}`;

      //! ACT
      const response = await test.step('create a post as ADMIN', async () => {
        return postController.create(
          { title, tagIds: ['tag_ts'] },
          { accessToken: access_token },
        );
      });

      //! ASSERT
      const json = await response.json();

      await test.step('check that status code = 201', async () => {
        expect(response.status()).toBe(201);
      });

      await test.step('check the response contract', async () => {
        expect.soft(json.title).toBe(title);
        expect.soft(json.slug).toBe('test-post-' + title.split(' ').pop());
        expect.soft(json.isPublished).toBe(false);
        expect.soft(json.publishedAt).toBeNull();
        expect.soft(
          json.tags.some((t: { id: string }) => t.id === 'tag_ts'),
        ).toBe(true);
      });
    },
  );

  test(
    'an ADMIN can publish a post immediately, and it becomes visible in the public list',
    { tag: ['@posts'] },
    async ({ request }) => {
      //! ARRANGE
      const postController = new PostController(request);
      const { access_token } = await loginPassword(
        request,
        SEED_ADMIN.email,
        SEED_ADMIN.password,
      );
      const title = `Published Post ${Date.now()}`;

      //! ACT
      const createResponse = await test.step('create a published post as ADMIN', async () => {
        return postController.create(
          { title, isPublished: true },
          { accessToken: access_token, failOnStatusCode: true },
        );
      });
      const created = await createResponse.json();

      const listResponse = await test.step('list posts anonymously', async () => {
        return postController.list();
      });

      //! ASSERT
      const listJson = await listResponse.json();

      await test.step('check that the post was published immediately', async () => {
        expect.soft(created.isPublished).toBe(true);
        expect(created.publishedAt).not.toBeNull();
      });

      await test.step('check that the published post is visible in the public list', async () => {
        expect(listJson.some((p: { id: string }) => p.id === created.id)).toBe(
          true,
        );
      });
    },
  );

  test(
    'a title under 3 characters is rejected with 400',
    { tag: ['@posts'] },
    async ({ request }) => {
      //! ARRANGE
      const postController = new PostController(request);
      const { access_token } = await loginPassword(
        request,
        SEED_ADMIN.email,
        SEED_ADMIN.password,
      );

      //! ACT
      const response = await test.step('create a post with a 2-character title as ADMIN', async () => {
        return postController.create(
          { title: 'ab' },
          { accessToken: access_token },
        );
      });

      //! ASSERT
      const json = await response.json();

      await test.step('check that status code = 400', async () => {
        expect(response.status()).toBe(400);
      });

      await test.step('check the error message', async () => {
        expect(json.error).toBe('Title must be at least 3 characters');
      });
    },
  );
});
