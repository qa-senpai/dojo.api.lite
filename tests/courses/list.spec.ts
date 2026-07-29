import { test, expect } from '@playwright/test';
import { SEED_ADMIN, SEED_USER, getUserAccessToken } from '../helpers/oauth';

// Matches the seed data in src/lib/sqlite.ts.
const PUBLISHED_SLUGS = ['introduction-to-typescript', 'nextjs-api-development'];
const DRAFT_SLUG = 'advanced-devops-pipelines';

test.describe('GET /api/courses', () => {
  test('returns only published courses for an anonymous request', async ({
    request,
  }) => {
    const res = await request.get('/api/courses');
    expect(res.status()).toBe(200);

    const body = await res.json();
    const slugs = body.data.map((c: { slug: string }) => c.slug);
    expect(slugs.sort()).toEqual([...PUBLISHED_SLUGS].sort());
    expect(slugs).not.toContain(DRAFT_SLUG);
  });

  test('returns only published courses for an authenticated non-admin user', async ({
    request,
  }) => {
    const token = await getUserAccessToken(request, SEED_USER);
    const res = await request.get('/api/courses', {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(res.status()).toBe(200);

    const body = await res.json();
    const slugs = body.data.map((c: { slug: string }) => c.slug);
    expect(slugs).not.toContain(DRAFT_SLUG);
  });

  test('includes unpublished courses for an admin', async ({ request }) => {
    const token = await getUserAccessToken(request, SEED_ADMIN);
    const res = await request.get('/api/courses', {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(res.status()).toBe(200);

    const body = await res.json();
    const slugs = body.data.map((c: { slug: string }) => c.slug);
    expect(slugs).toContain(DRAFT_SLUG);
  });

  test('returns the documented course and pagination shape', async ({
    request,
  }) => {
    const res = await request.get('/api/courses');
    const body = await res.json();

    expect(body.pagination).toMatchObject({
      page: 1,
      limit: 20,
      total: PUBLISHED_SLUGS.length,
      totalPages: 1,
    });

    const course = body.data.find(
      (c: { slug: string }) => c.slug === 'introduction-to-typescript',
    );
    expect(course).toMatchObject({
      title: 'Introduction to TypeScript',
      slug: 'introduction-to-typescript',
      isPublished: true,
      price: 29.99,
    });
    expect(course.categories).toEqual(
      expect.arrayContaining([expect.objectContaining({ slug: 'web-development' })]),
    );
    expect(course._count).toMatchObject({ chapters: 5, purchases: 12 });
  });

  test('filters by category slug', async ({ request }) => {
    const res = await request.get('/api/courses?category=devops');
    expect(res.status()).toBe(200);

    const body = await res.json();
    // The only course in the devops category is the unpublished draft, so an
    // anonymous request sees an empty (but valid) page.
    expect(body.data).toEqual([]);
    expect(body.pagination.total).toBe(0);
  });

  test('filters by search term across title and description', async ({
    request,
  }) => {
    const res = await request.get('/api/courses?search=TypeScript');
    expect(res.status()).toBe(200);

    const body = await res.json();
    const slugs = body.data.map((c: { slug: string }) => c.slug);
    expect(slugs).toEqual(['introduction-to-typescript']);
  });

  test('paginates results respecting page and limit', async ({ request }) => {
    const res = await request.get('/api/courses?page=1&limit=1');
    expect(res.status()).toBe(200);

    const body = await res.json();
    expect(body.data).toHaveLength(1);
    expect(body.pagination).toMatchObject({
      page: 1,
      limit: 1,
      total: PUBLISHED_SLUGS.length,
      totalPages: PUBLISHED_SLUGS.length,
    });

    const page2 = await (
      await request.get('/api/courses?page=2&limit=1')
    ).json();
    expect(page2.data).toHaveLength(1);
    expect(page2.data[0].slug).not.toBe(body.data[0].slug);
  });
});
