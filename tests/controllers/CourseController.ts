import { BaseController } from './BaseController';

export class CourseController extends BaseController {
  endpoint = '/api/courses';

  async create(
    data: CreateCourseRequest,
    options?: { token?: string; failOnStatusCode?: boolean },
  ) {
    const response = await this.request.post(this.endpoint, {
      data,
      headers: options?.token
        ? { Authorization: `Bearer ${options.token}` }
        : undefined,
      failOnStatusCode: options?.failOnStatusCode ?? false,
    });

    return response;
  }

  async update(
    courseId: string,
    data: UpdateCourseRequest,
    options?: { token?: string; failOnStatusCode?: boolean },
  ) {
    const response = await this.request.patch(`${this.endpoint}/${courseId}`, {
      data,
      headers: options?.token
        ? { Authorization: `Bearer ${options.token}` }
        : undefined,
      failOnStatusCode: options?.failOnStatusCode ?? false,
    });

    return response;
  }

  async get(
    courseId: string,
    options?: { token?: string; failOnStatusCode?: boolean },
  ) {
    const response = await this.request.get(`${this.endpoint}/${courseId}`, {
      headers: options?.token
        ? { Authorization: `Bearer ${options.token}` }
        : undefined,
      failOnStatusCode: options?.failOnStatusCode ?? false,
    });

    return response;
  }
}

export interface CreateCourseRequest {
  title: string;
}

export interface UpdateCourseRequest {
  title?: string;
  description?: string | null;
  imageUrl?: string | null;
  price?: number | null;
  isPublished?: boolean;
  authorName?: string | null;
  authorRole?: string | null;
}
