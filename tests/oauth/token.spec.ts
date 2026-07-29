import { test, expect } from '@playwright/test';
import {
  SEED_ADMIN,
  SEED_USER,
  SEED_CLIENT,
  passwordGrant,
  clientCredentialsGrant,
  refreshTokenGrant,
} from '../helpers/oauth';

test.describe('POST /api/oauth/token — password grant', () => {
  test('issues tokens for a valid admin login', async ({ request }) => {
    const res = await passwordGrant(request, SEED_ADMIN);
    expect(res.status()).toBe(200);

    const body = await res.json();
    expect(body).toMatchObject({ token_type: 'Bearer', expires_in: 900 });
    expect(typeof body.access_token).toBe('string');
    expect(typeof body.refresh_token).toBe('string');
    expect(body.scope.split(' ').sort()).toEqual(['admin', 'read', 'write']);
  });

  test('issues tokens for a valid regular user login', async ({ request }) => {
    const res = await passwordGrant(request, SEED_USER);
    expect(res.status()).toBe(200);

    const body = await res.json();
    expect(body.scope.split(' ').sort()).toEqual(['read', 'write']);
  });

  test('narrows scope when a subset is requested', async ({ request }) => {
    const res = await passwordGrant(request, { ...SEED_USER, scope: 'read' });
    const body = await res.json();
    expect(body.scope).toBe('read');
  });

  test('drops scopes the role is not entitled to', async ({ request }) => {
    const res = await passwordGrant(request, {
      ...SEED_USER,
      scope: 'read admin',
    });
    const body = await res.json();
    expect(body.scope).toBe('read');
  });

  test('rejects an unknown email', async ({ request }) => {
    const res = await passwordGrant(request, {
      email: 'nobody@dojo.api',
      password: 'whatever',
    });
    expect(res.status()).toBe(401);
    expect((await res.json()).error).toBe('invalid_grant');
  });

  test('rejects a wrong password', async ({ request }) => {
    const res = await passwordGrant(request, {
      email: SEED_ADMIN.email,
      password: 'wrong-password',
    });
    expect(res.status()).toBe(401);
    expect((await res.json()).error).toBe('invalid_grant');
  });

  test('rejects a malformed email', async ({ request }) => {
    const res = await passwordGrant(request, {
      email: 'not-an-email',
      password: 'Password1',
    });
    expect(res.status()).toBe(400);
    expect((await res.json()).error).toBe('invalid_request');
  });

  test('rejects a missing password', async ({ request }) => {
    const res = await request.post('/api/oauth/token', {
      data: { grant_type: 'password', email: SEED_ADMIN.email },
    });
    expect(res.status()).toBe(400);
    expect((await res.json()).error).toBe('invalid_request');
  });
});

test.describe('POST /api/oauth/token — client_credentials grant', () => {
  test('issues a client access token', async ({ request }) => {
    const res = await clientCredentialsGrant(request, {
      client_id: SEED_CLIENT.clientId,
      client_secret: SEED_CLIENT.clientSecret,
    });
    expect(res.status()).toBe(200);

    const body = await res.json();
    expect(body).toMatchObject({ token_type: 'Bearer', expires_in: 900 });
    expect(typeof body.access_token).toBe('string');
    expect(body.refresh_token).toBeUndefined();
    expect(body.scope.split(' ').sort()).toEqual(['read', 'write']);
  });

  test('narrows scope when a subset is requested', async ({ request }) => {
    const res = await clientCredentialsGrant(request, {
      client_id: SEED_CLIENT.clientId,
      client_secret: SEED_CLIENT.clientSecret,
      scope: 'read',
    });
    const body = await res.json();
    expect(body.scope).toBe('read');
  });

  test('rejects an unknown client_id', async ({ request }) => {
    const res = await clientCredentialsGrant(request, {
      client_id: 'no_such_client',
      client_secret: 'irrelevant',
    });
    expect(res.status()).toBe(401);
    expect((await res.json()).error).toBe('invalid_client');
  });

  test('rejects a wrong client_secret', async ({ request }) => {
    const res = await clientCredentialsGrant(request, {
      client_id: SEED_CLIENT.clientId,
      client_secret: 'wrong-secret',
    });
    expect(res.status()).toBe(401);
    expect((await res.json()).error).toBe('invalid_client');
  });

  test('rejects a missing client_secret', async ({ request }) => {
    const res = await request.post('/api/oauth/token', {
      data: {
        grant_type: 'client_credentials',
        client_id: SEED_CLIENT.clientId,
      },
    });
    expect(res.status()).toBe(400);
    expect((await res.json()).error).toBe('invalid_request');
  });
});

test.describe('POST /api/oauth/token — refresh_token grant', () => {
  test('rotates the refresh token and issues a fresh access token', async ({
    request,
  }) => {
    const login = await passwordGrant(request, SEED_USER);
    const { refresh_token: oldRefreshToken } = await login.json();

    const res = await refreshTokenGrant(request, oldRefreshToken);
    expect(res.status()).toBe(200);

    const body = await res.json();
    // Same claims + same iat second yields a byte-identical HS256 token, so
    // access_token equality isn't a meaningful freshness signal here — the
    // refresh_token (a random UUID) is what's guaranteed to rotate.
    expect(typeof body.access_token).toBe('string');
    expect(typeof body.refresh_token).toBe('string');
    expect(body.refresh_token).not.toBe(oldRefreshToken);
    expect(body.scope.split(' ').sort()).toEqual(['read', 'write']);
  });

  test('preserves the narrowed scope from the original grant', async ({
    request,
  }) => {
    const login = await passwordGrant(request, { ...SEED_USER, scope: 'read' });
    const { refresh_token } = await login.json();

    const res = await refreshTokenGrant(request, refresh_token);
    const body = await res.json();
    expect(body.scope).toBe('read');
  });

  test('rejects a reused (already rotated) refresh token', async ({
    request,
  }) => {
    const login = await passwordGrant(request, SEED_USER);
    const { refresh_token } = await login.json();

    const first = await refreshTokenGrant(request, refresh_token);
    expect(first.status()).toBe(200);

    const second = await refreshTokenGrant(request, refresh_token);
    expect(second.status()).toBe(401);
    expect((await second.json()).error).toBe('invalid_grant');
  });

  test('rejects an unknown refresh token', async ({ request }) => {
    const res = await refreshTokenGrant(request, 'not-a-real-refresh-token');
    expect(res.status()).toBe(401);
    expect((await res.json()).error).toBe('invalid_grant');
  });

  test('rejects a missing refresh_token field', async ({ request }) => {
    const res = await request.post('/api/oauth/token', {
      data: { grant_type: 'refresh_token' },
    });
    expect(res.status()).toBe(400);
    expect((await res.json()).error).toBe('invalid_request');
  });
});

test.describe('POST /api/oauth/token — request validation', () => {
  test('rejects a missing grant_type', async ({ request }) => {
    const res = await request.post('/api/oauth/token', { data: {} });
    expect(res.status()).toBe(400);
    expect((await res.json()).error).toBe('invalid_request');
  });

  test('rejects an unsupported grant_type', async ({ request }) => {
    const res = await request.post('/api/oauth/token', {
      data: { grant_type: 'authorization_code' },
    });
    expect(res.status()).toBe(400);
    expect((await res.json()).error).toBe('invalid_request');
  });
});
