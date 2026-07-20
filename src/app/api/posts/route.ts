import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth';
import { errorResponse } from '@/lib/errors';
import { createPost, findPostBySlug, listPosts } from '@/lib/mock-db';
import { slugify } from '@/lib/utils';

export async function GET() {
  return NextResponse.json(listPosts());
}

export async function POST(req: Request) {
  try {
    await requireAdmin(req);
  } catch (e) {
    return errorResponse(e);
  }

  const { title, excerpt, content, imageUrl, tagIds, isPublished } =
    await req.json();

  if (!title || typeof title !== 'string' || title.trim().length < 3) {
    return NextResponse.json(
      { error: 'Title must be at least 3 characters' },
      { status: 400 },
    );
  }

  let slug = slugify(title);
  const existing = findPostBySlug(slug);
  if (existing) {
    slug = `${slug}-${Date.now()}`;
  }

  const post = createPost({
    title: title.trim(),
    slug,
    excerpt: excerpt?.trim() || null,
    content: content || null,
    imageUrl: imageUrl || null,
    isPublished: isPublished ?? false,
    tagIds: Array.isArray(tagIds) ? tagIds : [],
  });

  return NextResponse.json(post, { status: 201 });
}
