import { test, expect } from '@playwright/test';
import {
  SEED_ADMIN,
  SEED_USER,
  SEED_CLIENT,
  getUserAccessToken,
  getClientAccessToken,
} from '../helpers/oauth';

test.describe('GET /api/oauth/userinfo', () => {
  test('returns the admin profile for a valid user access token', async ({
    request,
  }) => {
    const token = await getUserAccessToken(request, SEED_ADMIN);
    const res = await request.get('/api/oauth/userinfo', {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(res.status()).toBe(200);

    const body = await res.json();
    expect(body).toMatchObject({
      email: SEED_ADMIN.email,
      name: 'Admin User',
      role: 'ADMIN',
      isActive: true,
    });
    expect(body.id).toBeTruthy();
    expect(body.createdAt).toBeTruthy();
    expect(body.hashedPassword).toBeUndefined();
  });

  test('returns the regular user profile for a valid user access token', async ({
    request,
  }) => {
    const token = await getUserAccessToken(request, SEED_USER);
    const res = await request.get('/api/oauth/userinfo', {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(res.status()).toBe(200);

    const body = await res.json();
    expect(body).toMatchObject({
      email: SEED_USER.email,
      name: 'Test User',
      role: 'USER',
      isActive: true,
    });
  });

  test('returns client identity for a valid client access token', async ({
    request,
  }) => {
    const token = await getClientAccessToken(request);
    const res = await request.get('/api/oauth/userinfo', {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(res.status()).toBe(200);

    const body = await res.json();
    expect(body.sub).toBe(SEED_CLIENT.clientId);
    expect(body.type).toBe('client');
    expect(body.scopes.sort()).toEqual(['read', 'write']);
  });

  test('rejects a request with no Authorization header', async ({
    request,
  }) => {
    const res = await request.get('/api/oauth/userinfo');
    expect(res.status()).toBe(401);
  });

  test('rejects a non-Bearer Authorization header', async ({ request }) => {
    const res = await request.get('/api/oauth/userinfo', {
      headers: { Authorization: 'Basic dXNlcjpwYXNz' },
    });
    expect(res.status()).toBe(401);
  });

  test('rejects an invalid/garbage token', async ({ request }) => {
    const res = await request.get('/api/oauth/userinfo', {
      headers: { Authorization: 'Bearer not-a-real-jwt' },
    });
    expect(res.status()).toBe(401);
  });

  test('rejects a well-formed but tampered token', async ({ request }) => {
    const token = await getUserAccessToken(request, SEED_USER);
    const flip = token.endsWith('a') ? 'b' : 'a';
    const tampered = token.slice(0, -1) + flip;

    const res = await request.get('/api/oauth/userinfo', {
      headers: { Authorization: `Bearer ${tampered}` },
    });
    expect(res.status()).toBe(401);
  });
});
