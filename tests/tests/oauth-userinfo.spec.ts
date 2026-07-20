import { test, expect } from '@playwright/test';
import { UserInfoController } from '../app/controllers/UserInfoController';
import {
  SEED_USER,
  loginClientCredentials,
  loginPassword,
} from '../app/helpers/oauth';

test.describe('GET /api/oauth/userinfo', () => {
  test(
    'returns the client identity for a client_credentials token',
    { tag: ['@oauth', '@smoke'] },
    async ({ request }) => {
      //! ARRANGE
      const userInfoController = new UserInfoController(request);
      const { access_token } = await loginClientCredentials(request);

      //! ACT
      const response = await test.step(
        'get userinfo with a client_credentials token',
        async () => {
          return userInfoController.get({ accessToken: access_token });
        },
      );

      //! ASSERT
      await test.step('check that status code = 200', async () => {
        expect(response.status()).toBe(200);
      });

      await test.step('check that the client identity is returned', async () => {
        expect(await response.json()).toEqual({
          sub: 'client_test_app',
          type: 'client',
          scopes: ['read', 'write'],
        });
      });
    },
  );

  test(
    'returns the user profile for a password-grant token',
    { tag: ['@oauth', '@smoke'] },
    async ({ request }) => {
      //! ARRANGE
      const userInfoController = new UserInfoController(request);
      const { access_token } = await loginPassword(
        request,
        SEED_USER.email,
        SEED_USER.password,
      );

      //! ACT
      const response = await test.step(
        'get userinfo with a password-grant token',
        async () => {
          return userInfoController.get({ accessToken: access_token });
        },
      );

      //! ASSERT
      const body = await response.json();

      await test.step('check that status code = 200', async () => {
        expect(response.status()).toBe(200);
      });

      await test.step('check that the user profile is returned', async () => {
        expect(body).toMatchObject({
          id: 'user_regular',
          email: SEED_USER.email,
          name: 'Test User',
          role: 'USER',
          isActive: true,
        });
        expect(body).not.toHaveProperty('hashedPassword');
      });
    },
  );

  test(
    'rejects a request with no Authorization header',
    { tag: ['@oauth'] },
    async ({ request }) => {
      //! ARRANGE
      const userInfoController = new UserInfoController(request);

      //! ACT
      const response = await test.step(
        'get userinfo with no Authorization header',
        async () => {
          return userInfoController.get();
        },
      );

      //! ASSERT
      await test.step('check that status code = 401', async () => {
        expect(response.status()).toBe(401);
      });

      await test.step('check the error body', async () => {
        expect(await response.json()).toEqual({ error: 'Unauthorized' });
      });
    },
  );
});
