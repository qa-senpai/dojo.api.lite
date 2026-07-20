import { SignJWT } from 'jose';
import path from 'node:path';
import type { APIRequestContext, APIResponse } from '@playwright/test';

// Seeded credentials — see CLAUDE.md "Seed data and credentials".
export const SEED_ADMIN = { email: 'admin@dojo.api', password: 'Password1' };
export const SEED_USER = { email: 'user@dojo.api', password: 'Password1' };
export const SEED_CLIENT = {
  clientId: 'client_test_app',
  clientSecret: 'test-secret-do-not-use-in-production',
};

export function tokenRequest(
  request: APIRequestContext,
  data: Record<string, unknown>,
): Promise<APIResponse> {
  return request.post('/api/oauth/token', { data });
}

export async function loginPassword(
  request: APIRequestContext,
  email: string,
  password: string,
  scope?: string,
) {
  const res = await tokenRequest(request, {
    grant_type: 'password',
    email,
    password,
    ...(scope ? { scope } : {}),
  });
  if (!res.ok()) {
    throw new Error(`password grant failed: ${res.status()} ${await res.text()}`);
  }
  return res.json() as Promise<{
    access_token: string;
    refresh_token: string;
    scope: string;
    expires_in: number;
    token_type: string;
  }>;
}

export async function loginClientCredentials(
  request: APIRequestContext,
  scope?: string,
) {
  const res = await tokenRequest(request, {
    grant_type: 'client_credentials',
    client_id: SEED_CLIENT.clientId,
    client_secret: SEED_CLIENT.clientSecret,
    ...(scope ? { scope } : {}),
  });
  if (!res.ok()) {
    throw new Error(
      `client_credentials grant failed: ${res.status()} ${await res.text()}`,
    );
  }
  return res.json() as Promise<{
    access_token: string;
    scope: string;
    expires_in: number;
    token_type: string;
  }>;
}

// Signs a token with the same shape/secret as src/lib/jwt.ts but with an
// expiration in the past, to exercise the "expired token" row of the auth
// matrix without waiting out the real 15-minute lifetime.
export async function signExpiredAccessToken(payload: {
  sub: string;
  role: string;
  scopes: string[];
  type: 'user' | 'client';
}): Promise<string> {
  const secret = new TextEncoder().encode(loadJwtSecret());
  const now = Math.floor(Date.now() / 1000);

  return new SignJWT({
    role: payload.role,
    scopes: payload.scopes,
    type: payload.type,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(payload.sub)
    .setIssuedAt(now - 120)
    .setExpirationTime(now - 60)
    .setIssuer('dojo-api')
    .sign(secret);
}

function loadJwtSecret(): string {
  if (!process.env.JWT_SECRET) {
    process.loadEnvFile(path.join(process.cwd(), '.env'));
  }
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('JWT_SECRET is not set — is .env present?');
  }
  return secret;
}
