import type { APIRequestContext } from '@playwright/test';

export interface RequestOptions {
  accessToken?: string;
  failOnStatusCode?: boolean;
}

export abstract class BaseController {
  protected readonly request: APIRequestContext;
  protected abstract readonly endpoint: string;

  constructor(request: APIRequestContext) {
    this.request = request;
  }

  protected authHeaders(
    accessToken?: string,
  ): Record<string, string> | undefined {
    return accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined;
  }
}
