import { BaseController } from './BaseController';

export class ChapterController extends BaseController {
  private basePath(courseId: string) {
    return `/api/courses/${courseId}/chapters`;
  }

  async list(courseId: string, options?: RequestOptions) {
    const response = await this.request.get(this.basePath(courseId), {
      headers: authHeader(options?.token),
      failOnStatusCode: options?.failOnStatusCode ?? false,
    });

    return response;
  }

  async create(
    courseId: string,
    data: CreateChapterRequest,
    options?: RequestOptions,
  ) {
    const response = await this.request.post(this.basePath(courseId), {
      data,
      headers: authHeader(options?.token),
      failOnStatusCode: options?.failOnStatusCode ?? false,
    });

    return response;
  }

  async update(
    courseId: string,
    chapterId: string,
    data: UpdateChapterRequest,
    options?: RequestOptions,
  ) {
    const response = await this.request.patch(
      `${this.basePath(courseId)}/${chapterId}`,
      {
        data,
        headers: authHeader(options?.token),
        failOnStatusCode: options?.failOnStatusCode ?? false,
      },
    );

    return response;
  }

  async delete(courseId: string, chapterId: string, options?: RequestOptions) {
    const response = await this.request.delete(
      `${this.basePath(courseId)}/${chapterId}`,
      {
        headers: authHeader(options?.token),
        failOnStatusCode: options?.failOnStatusCode ?? false,
      },
    );

    return response;
  }

  async reorder(
    courseId: string,
    items: ReorderChaptersRequest['items'],
    options?: RequestOptions,
  ) {
    const response = await this.request.put(
      `${this.basePath(courseId)}/reorder`,
      {
        data: { items },
        headers: authHeader(options?.token),
        failOnStatusCode: options?.failOnStatusCode ?? false,
      },
    );

    return response;
  }
}

function authHeader(token?: string) {
  return token ? { Authorization: `Bearer ${token}` } : undefined;
}

interface RequestOptions {
  token?: string;
  failOnStatusCode?: boolean;
}

export interface CreateChapterRequest {
  title: string;
  description?: string | null;
}

export interface UpdateChapterRequest {
  title?: string;
  description?: string | null;
  isPublished?: boolean;
  isFree?: boolean;
  videoUrl?: string | null;
  position?: number;
}

export interface ReorderChaptersRequest {
  items: { id: string; position: number }[];
}
