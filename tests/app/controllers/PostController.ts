import { BaseController, RequestOptions } from './BaseController';

export interface CreatePostRequest {
  title: string;
  excerpt?: string;
  content?: string;
  imageUrl?: string;
  tagIds?: string[];
  isPublished?: boolean;
}

export class PostController extends BaseController {
  protected readonly endpoint = '/api/posts';

  async list(options?: RequestOptions) {
    const response = await this.request.get(this.endpoint, {
      headers: this.authHeaders(options?.accessToken),
      failOnStatusCode: options?.failOnStatusCode ?? false,
    });

    return response;
  }

  async create(data: CreatePostRequest, options?: RequestOptions) {
    const response = await this.request.post(this.endpoint, {
      data,
      headers: this.authHeaders(options?.accessToken),
      failOnStatusCode: options?.failOnStatusCode ?? false,
    });

    return response;
  }
}
