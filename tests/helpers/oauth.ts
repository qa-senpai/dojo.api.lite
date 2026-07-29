import type { APIRequestContext } from '@playwright/test';

// Matches the seed data in src/lib/sqlite.ts.
export const SEED_ADMIN = { email: 'admin@dojo.api', password: 'Password1' };
export const SEED_USER = { email: 'user@dojo.api', password: 'Password1' };
export const SEED_CLIENT = {
  clientId: 'client_test_app',
  clientSecret: 'test-secret-do-not-use-in-production',
};

export function passwordGrant(
  request: APIRequestContext,
  data: { email: string; password: string; scope?: string },
) {
  return request.post('/api/oauth/token', {
    data: { grant_type: 'password', ...data },
  });
}

export function clientCredentialsGrant(
  request: APIRequestContext,
  data: { client_id: string; client_secret: string; scope?: string },
) {
  return request.post('/api/oauth/token', {
    data: { grant_type: 'client_credentials', ...data },
  });
}

export function refreshTokenGrant(request: APIRequestContext, refreshToken: string) {
  return request.post('/api/oauth/token', {
    data: { grant_type: 'refresh_token', refresh_token: refreshToken },
  });
}

export async function getUserAccessToken(
  request: APIRequestContext,
  creds: { email: string; password: string } = SEED_USER,
): Promise<string> {
  const res = await passwordGrant(request, creds);
  const body = await res.json();
  return body.access_token;
}

export async function getClientAccessToken(
  request: APIRequestContext,
  creds: { client_id: string; client_secret: string } = {
    client_id: SEED_CLIENT.clientId,
    client_secret: SEED_CLIENT.clientSecret,
  },
): Promise<string> {
  const res = await clientCredentialsGrant(request, creds);
  const body = await res.json();
  return body.access_token;
}
