import { BaseController, RequestOptions } from './BaseController';

export class UserInfoController extends BaseController {
  protected readonly endpoint = '/api/oauth/userinfo';

  async get(options?: RequestOptions) {
    const response = await this.request.get(this.endpoint, {
      headers: this.authHeaders(options?.accessToken),
      failOnStatusCode: options?.failOnStatusCode ?? false,
    });

    return response;
  }
}
