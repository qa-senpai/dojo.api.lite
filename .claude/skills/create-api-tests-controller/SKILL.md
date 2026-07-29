---
name: create-api-tests-controller
description: when you need to generate API test controller, to hold all required methods for test execution
---

use method access modification like private, public, protected to create clean api for class

use BaseController to hold repeatable code (if BaseController needs to be updated - do it)

add interfaces for request like in updateUser method

```typescript
import { APIRequestContext } from '@playwright/test';
import { BaseController } from './BaseController';

export class UserController extends BaseController {
  endpoint = '/api/user';

  async updateUser(data: UserRequest, options?: { failOnStatusCode: boolean }) {
    const response = await this.request.put(this.endpoint, {
      data: user,
      failOnStatusCode: options.failOnStatusCode,
    });

    return response;
  }

  async createUser(user: {
    email: string;
    password: string;
    username: string;
  }) {
    const response = await this.request.post(this.endpoint, {
      data: user,
      failOnStatusCode: true,
    });

    return response;
  }

  async getCurrentUser() {
    const response = await this.request.get(this.endpoint, {
      failOnStatusCode: false,
    });

    return response;
  }
}

export interface UserRequest {
  user: {
    email?: string;
    username?: string;
    bio?: string;
    image?: string;
    password?: string;
  };
}
```
