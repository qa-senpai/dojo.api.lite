import type { APIRequestContext } from '@playwright/test';
import { CourseController } from '../controllers/CourseController';
import { ChapterController } from '../controllers/ChapterController';

// Chapter/course write tests must never mutate the seeded courses
// (course_ts/course_nextjs/course_draft) — other specs assert exact chapter
// counts against them, and there's no resetDb() between runs (the SQLite
// file persists across dev-server restarts). These helpers give mutating
// tests an isolated course to work against instead.

export async function createFreshCourse(
  request: APIRequestContext,
  token: string,
): Promise<string> {
  const courseController = new CourseController(request);
  const response = await courseController.create(
    { title: `Fixture Course ${Date.now()}-${Math.random()}` },
    { token, failOnStatusCode: true },
  );
  return (await response.json()).id as string;
}

export async function createFreshChapter(
  request: APIRequestContext,
  token: string,
  courseId: string,
  title = 'Fixture Chapter',
): Promise<string> {
  const chapterController = new ChapterController(request);
  const response = await chapterController.create(
    courseId,
    { title },
    { token, failOnStatusCode: true },
  );
  return (await response.json()).id as string;
}
