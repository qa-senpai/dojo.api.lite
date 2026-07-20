import { BaseController, RequestOptions } from './BaseController';

export interface ListCoursesParams {
  page?: number;
  limit?: number;
  category?: string;
  search?: string;
}

export class CourseController extends BaseController {
  protected readonly endpoint = '/api/courses';

  async list(params?: ListCoursesParams, options?: RequestOptions) {
    const response = await this.request.get(this.endpoint, {
      params: this.buildQuery(params),
      headers: this.authHeaders(options?.accessToken),
      failOnStatusCode: options?.failOnStatusCode ?? false,
    });

    return response;
  }

  private buildQuery(
    params?: ListCoursesParams,
  ): Record<string, string | number | boolean> {
    return Object.fromEntries(
      Object.entries(params ?? {}).filter(([, value]) => value !== undefined),
    ) as Record<string, string | number | boolean>;
  }
}
