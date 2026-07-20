import { NextResponse } from 'next/server';
import { getAuthUser, requireAdmin } from '@/lib/auth';
import { errorResponse } from '@/lib/errors';
import { createCourse, findCourseBySlug, listCourses } from '@/lib/mock-db';
import { slugify } from '@/lib/utils';

export async function GET(req: Request) {
  const auth = await getAuthUser(req);
  const isAdmin = auth?.role === 'ADMIN';

  const { searchParams } = new URL(req.url);
  const page = Math.max(1, parseInt(searchParams.get('page') ?? '1'));
  const limit = Math.min(
    50,
    Math.max(1, parseInt(searchParams.get('limit') ?? '20')),
  );
  const categorySlug = searchParams.get('category');
  const search = searchParams.get('search')?.trim();

  const { data: courses, total } = listCourses({
    page,
    limit,
    categorySlug,
    search,
    isAdmin,
  });

  return NextResponse.json({
    data: courses,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  });
}

export async function POST(req: Request) {
  try {
    await requireAdmin(req);
  } catch (e) {
    return errorResponse(e);
  }

  const { title } = await req.json();

  if (!title || typeof title !== 'string' || title.trim().length < 3) {
    return NextResponse.json(
      { error: 'Title must be at least 3 characters' },
      { status: 400 },
    );
  }

  let slug = slugify(title);
  const existing = findCourseBySlug(slug);
  if (existing) {
    slug = `${slug}-${Date.now()}`;
  }

  const course = createCourse({ title: title.trim(), slug });

  return NextResponse.json(course, { status: 201 });
}
