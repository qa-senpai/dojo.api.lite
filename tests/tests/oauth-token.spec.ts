import { test, expect } from '@playwright/test';
import { TokenController } from '../app/controllers/TokenController';
import { SEED_CLIENT, SEED_USER, loginPassword } from '../app/helpers/oauth';

// JWT access tokens are three dot-separated base64url segments.
const JWT_PATTERN = /^[\w-]+\.[\w-]+\.[\w-]+$/;

test.describe('POST /api/oauth/token', () => {
  test(
    'client_credentials grant issues an access token scoped to the client',
    { tag: ['@oauth', '@smoke'] },
    async ({ request }) => {
      //! ARRANGE
      const tokenController = new TokenController(request);

      //! ACT
      const response = await test.step(
        'request a token via client_credentials',
        async () => {
          return tokenController.issueToken({
            grant_type: 'client_credentials',
            client_id: SEED_CLIENT.clientId,
            client_secret: SEED_CLIENT.clientSecret,
          });
        },
      );

      //! ASSERT
      const body = await response.json();

      await test.step('check that status code = 200', async () => {
        expect(response.status()).toBe(200);
      });

      await test.step('check the issued token shape', async () => {
        expect(body.access_token).toMatch(JWT_PATTERN);
        expect.soft(body.token_type).toBe('Bearer');
        expect.soft(body.expires_in).toBe(900);
        expect.soft(body.scope).toBe('read write');
        expect.soft(body.refresh_token).toBeUndefined();
      });
    },
  );

  test(
    'password grant issues access + refresh tokens for a valid user',
    { tag: ['@oauth', '@smoke'] },
    async ({ request }) => {
      //! ARRANGE
      const tokenController = new TokenController(request);

      //! ACT
      const response = await test.step(
        'request a token via password grant',
        async () => {
          return tokenController.issueToken({
            grant_type: 'password',
            email: SEED_USER.email,
            password: SEED_USER.password,
          });
        },
      );

      //! ASSERT
      const body = await response.json();

      await test.step('check that status code = 200', async () => {
        expect(response.status()).toBe(200);
      });

      await test.step('check the issued token shape', async () => {
        expect(body.access_token).toMatch(JWT_PATTERN);
        expect(body.refresh_token).toBeTruthy();
        expect.soft(body.scope).toBe('read write');
      });
    },
  );

  test(
    'refresh_token grant rotates the refresh token and issues a new access token',
    { tag: ['@oauth', '@smoke'] },
    async ({ request }) => {
      //! ARRANGE
      const tokenController = new TokenController(request);
      const initial = await loginPassword(
        request,
        SEED_USER.email,
        SEED_USER.password,
      );

      //! ACT
      const response = await test.step(
        'exchange the refresh token for a new token pair',
        async () => {
          return tokenController.issueToken({
            grant_type: 'refresh_token',
            refresh_token: initial.refresh_token,
          });
        },
      );

      //! ASSERT
      const body = await response.json();

      await test.step('check that status code = 200', async () => {
        expect(response.status()).toBe(200);
      });

      await test.step('check that a fresh, rotated refresh token is issued', async () => {
        expect(body.access_token).toMatch(JWT_PATTERN);
        expect(body.refresh_token).toBeTruthy();
        expect(body.refresh_token).not.toBe(initial.refresh_token);
        expect.soft(body.scope).toBe(initial.scope);
      });
    },
  );
});
