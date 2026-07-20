import { POST as tokenHandler } from '@/app/api/oauth/token/route';
import { POST as createCourseHandler } from '@/app/api/courses/route';

const TOKEN_URL = 'http://localhost:3000/api/oauth/token';
const COURSES_URL = 'http://localhost:3000/api/courses';

function jsonRequest(url: string, body: unknown, token?: string) {
  return new Request(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
}

test('authorization flow: no token -> wrong role -> admin token -> refresh rotation', async () => {
  // 1. No Authorization header at all -> requireAdmin() rejects with 401
  const noAuthRes = await createCourseHandler(
    jsonRequest(COURSES_URL, { title: 'Should not be created' }),
  );
  expect(noAuthRes.status).toBe(401);

  // 2. Log in as a regular USER
  const userTokenRes = await tokenHandler(
    jsonRequest(TOKEN_URL, {
      grant_type: 'password',
      email: 'user@dojo.api',
      password: 'Password1',
    }),
  );
  expect(userTokenRes.status).toBe(200);
  const userTokens = await userTokenRes.json();
  expect(userTokens.access_token).toBeTruthy();
  expect(userTokens.refresh_token).toBeTruthy();

  // 3. USER has a valid token but lacks the ADMIN role required by
  // requireAdmin() -> 403, not 401
  const userCreateRes = await createCourseHandler(
    jsonRequest(
      COURSES_URL,
      { title: 'Should still not be created' },
      userTokens.access_token,
    ),
  );
  expect(userCreateRes.status).toBe(403);

  // 4. Log in as ADMIN and successfully create a course
  const adminTokenRes = await tokenHandler(
    jsonRequest(TOKEN_URL, {
      grant_type: 'password',
      email: 'admin@dojo.api',
      password: 'Password1',
    }),
  );
  expect(adminTokenRes.status).toBe(200);
  const adminTokens = await adminTokenRes.json();

  const adminCreateRes = await createCourseHandler(
    jsonRequest(
      COURSES_URL,
      { title: `Authz Test Course ${Date.now()}` },
      adminTokens.access_token,
    ),
  );
  expect(adminCreateRes.status).toBe(201);
  const created = await adminCreateRes.json();
  expect(created.id).toBeTruthy();

  // 5. Refresh token rotation: old refresh token is consumed and can't be reused
  const refreshRes = await tokenHandler(
    jsonRequest(TOKEN_URL, {
      grant_type: 'refresh_token',
      refresh_token: userTokens.refresh_token,
    }),
  );
  expect(refreshRes.status).toBe(200);
  const rotated = await refreshRes.json();
  expect(rotated.refresh_token).not.toBe(userTokens.refresh_token);

  const reuseOldRefreshRes = await tokenHandler(
    jsonRequest(TOKEN_URL, {
      grant_type: 'refresh_token',
      refresh_token: userTokens.refresh_token,
    }),
  );
  expect(reuseOldRefreshRes.status).toBe(401);
});
