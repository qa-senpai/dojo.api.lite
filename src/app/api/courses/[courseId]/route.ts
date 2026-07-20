import { NextResponse } from 'next/server';
import { getAuthUser, requireAdmin } from '@/lib/auth';
import { errorResponse } from '@/lib/errors';
import {
  deleteCourse,
  findCourseById,
  findCourseBySlug,
  updateCourse,
} from '@/lib/mock-db';
import { slugify } from '@/lib/utils';

export async function GET(
  req: Request,
  { params }: { params: Promise<{ courseId: string }> },
) {
  const { courseId } = await params;
  const auth = await getAuthUser(req);
  const isAdmin = auth?.role === 'ADMIN';

  const course = findCourseById(courseId);

  if (!course || (!isAdmin && !course.isPublished)) {
    return NextResponse.json({ error: 'Course not found' }, { status: 404 });
  }

  const chapters = isAdmin
    ? course.chapters
    : course.chapters.filter((c) => c.isPublished);

  return NextResponse.json({
    ...course,
    chapters: [...chapters].sort((a, b) => a.position - b.position),
  });
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ courseId: string }> },
) {
  try {
    await requireAdmin(req);
  } catch (e) {
    return errorResponse(e);
  }

  const { courseId } = await params;
  const values = await req.json();

  if (values.title) {
    let slug = slugify(values.title);
    const existing = findCourseBySlug(slug);
    if (existing && existing.id !== courseId) {
      slug = `${slug}-${Date.now()}`;
    }
    values.slug = slug;
  }

  const course = updateCourse(courseId, values);

  if (!course) {
    return NextResponse.json({ error: 'Course not found' }, { status: 404 });
  }

  return NextResponse.json(course);
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ courseId: string }> },
) {
  try {
    await requireAdmin(req);
  } catch (e) {
    return errorResponse(e);
  }

  const { courseId } = await params;

  const deleted = deleteCourse(courseId);
  if (!deleted) {
    return NextResponse.json({ error: 'Course not found' }, { status: 404 });
  }

  return NextResponse.json({ success: true });
}
