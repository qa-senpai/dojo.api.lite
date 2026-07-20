import { BaseController, RequestOptions } from './BaseController';

export interface TokenRequestBody {
  grant_type: 'client_credentials' | 'password' | 'refresh_token';
  client_id?: string;
  client_secret?: string;
  email?: string;
  password?: string;
  scope?: string;
  refresh_token?: string;
}

export class TokenController extends BaseController {
  protected readonly endpoint = '/api/oauth/token';

  async issueToken(data: TokenRequestBody, options?: RequestOptions) {
    const response = await this.request.post(this.endpoint, {
      data,
      failOnStatusCode: options?.failOnStatusCode ?? false,
    });

    return response;
  }
}
