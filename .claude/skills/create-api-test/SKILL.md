---
name: create-api-test
description: use it when you need to create api tests to cover feature or bug. using playwright, typescript best practices
user-invocable: true
---

Use playwright-test framework and typescript to cover features with tests.

Cover it only with critical business scenario, don`t cover edge-cases. Focus only on critical path.

If you need helper functions - create Controller class in folder tests/app/controllers and fill it with needed content with a skill
.claude/skills/create-api-tests-controller/SKILL.md

```typescript
import { test, expect } from '@playwright/test';
import { Locations } from '../../apps/fakeapi.platzi/json-schemas/Locations';
import { LocationController } from '../../apps/controllers/LocationController';

test(
  'get locations by origin - response should contain all needed info',
  {
    tag: ['@locations', '@smoke'],
  },
  async ({ request }) => {
    //! ARRANGE
    const locationController = new LocationController(request);

    //! ACT
    const response = await test.step('get locations by origin', async () => {
      const response = await locationController.get({
        params: {
          origin: '6.2071641,-75.5720321',
        },
        options: { failOnStatusCode: true },
      });

      return response;
    });

    //! ASSERT
    const json = await response.json();

    await test.step('check that status code = 200', async () => {
      expect(response.status()).toBe(200);
    });

    await test.step('check that json correspond to expected json schema', async () => {
      const result = Locations.safeParse(json);
      expect(result.success, { message: result.error?.message }).toBeTruthy();
    });

    await test.step('check that headers', async () => {
      const headers = response.headers();

      expect.soft(headers['access-control-allow-origin']).toBe('*');
      expect.soft(Number(headers['content-length'])).toBeGreaterThan(1000);
      expect.soft(headers['content-security-policy']).toContain('base-uri');
    });

    await test.step('check json data', async () => {
      for (const location of json) {
        expect.soft(location.latitude).toBeGreaterThanOrEqual(6);
        expect.soft(location.latitude).toBeLessThanOrEqual(7);

        expect.soft(location.longitude).toBeLessThanOrEqual(-75);
        expect.soft(location.longitude).toBeGreaterThanOrEqual(-76);
      }
    });
  },
);
```
