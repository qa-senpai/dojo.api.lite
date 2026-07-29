---
name: create-api-tests
description: use it when you need to create api tests to cover features or bugs, using playwright and typescript best practices
---

use playwright-test framework and typescript to cover features with API tests

focus only on critical business scenarios and only cover edge cases if I directly ask you about

use this code as example of output that I expect

if you need to create a controller for test use skill
.claude/skills/create-api-controller/SKILL.md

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
