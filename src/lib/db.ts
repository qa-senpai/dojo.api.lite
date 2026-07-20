// Data access layer. Route handlers call these helpers and never touch `db`
// directly — the same rule that applied to the old in-memory store.
//
// The helper shapes deliberately mirror Prisma call shapes:
//   toListItem ≈ findMany({ include: { categories, _count } })
//   toDetail   ≈ findUnique({ include: { categories, chapters } })
//   toScalar   ≈ a bare create()/update() with no include

import { db } from '@/lib/sqlite';

export interface User {
  id: string;
  email: string;
  name: string | null;
  hashedPassword: string;
  role: 'USER' | 'ADMIN';
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface OAuthClient {
  id: string;
  clientId: string;
  clientSecret: string; // hashed
  name: string;
  grants: string[];
  scopes: string[];
  isActive: boolean;
}

export interface RefreshToken {
  id: string;
  token: string;
  userId: string | null;
  clientId: string | null;
  scopes: string[];
  expiresAt: Date;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
}

export interface Chapter {
  id: string;
  title: string;
  position: number;
  isPublished: boolean;
  isFree: boolean;
  videoUrl: string | null;
}

export interface Tag {
  id: string;
  name: string;
  slug: string;
}

// ─── Row → domain mapping ────────────────────────────────────

type Row = Record<string, unknown>;

const bool = (v: unknown) => v === 1;
const date = (v: unknown) => new Date(v as string);
const dateOrNull = (v: unknown) => (v == null ? null : new Date(v as string));

function toUser(row: Row): User {
  return {
    id: row.id as string,
    email: row.email as string,
    name: row.name as string | null,
    hashedPassword: row.hashed_password as string,
    role: row.role as 'USER' | 'ADMIN',
    isActive: bool(row.is_active),
    createdAt: date(row.created_at),
    updatedAt: date(row.updated_at),
  };
}

function toChapter(row: Row): Chapter {
  return {
    id: row.id as string,
    title: row.title as string,
    position: row.position as number,
    isPublished: bool(row.is_published),
    isFree: bool(row.is_free),
    videoUrl: row.video_url as string | null,
  };
}

// ─── Ids ─────────────────────────────────────────────────────

const bumpCounter = db.prepare(
  'UPDATE id_counter SET value = value + 1 WHERE id = 1 RETURNING value',
);

export function nextId(prefix: string): string {
  const { value } = bumpCounter.get() as { value: number };
  return `${prefix}_${value}`;
}

// ─── Users ───────────────────────────────────────────────────

const selectUserByEmail = db.prepare('SELECT * FROM users WHERE email = ?');
const selectUserById = db.prepare('SELECT * FROM users WHERE id = ?');
const insertUser = db.prepare(`
  INSERT INTO users (id, email, name, hashed_password, role, is_active, created_at, updated_at)
  VALUES (@id, @email, @name, @hashedPassword, @role, @isActive, @createdAt, @updatedAt)
`);

export function findUserByEmail(email: string): User | undefined {
  const row = selectUserByEmail.get(email) as Row | undefined;
  return row ? toUser(row) : undefined;
}

export function findUserById(id: string): User | undefined {
  const row = selectUserById.get(id) as Row | undefined;
  return row ? toUser(row) : undefined;
}

export function createUser(data: {
  email: string;
  name: string | null;
  hashedPassword: string;
  role?: 'USER' | 'ADMIN';
}): User {
  const now = new Date();
  const user: User = {
    id: nextId('user'),
    email: data.email,
    name: data.name,
    hashedPassword: data.hashedPassword,
    role: data.role ?? 'USER',
    isActive: true,
    createdAt: now,
    updatedAt: now,
  };

  insertUser.run({
    ...user,
    isActive: 1,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  });

  return user;
}

// ─── OAuth clients ───────────────────────────────────────────

const selectClientByClientId = db.prepare(
  'SELECT * FROM oauth_clients WHERE client_id = ?',
);

export function findClientByClientId(
  clientId: string,
): OAuthClient | undefined {
  const row = selectClientByClientId.get(clientId) as Row | undefined;
  if (!row) return undefined;

  return {
    id: row.id as string,
    clientId: row.client_id as string,
    clientSecret: row.client_secret as string,
    name: row.name as string,
    grants: JSON.parse(row.grants as string),
    scopes: JSON.parse(row.scopes as string),
    isActive: bool(row.is_active),
  };
}

// ─── Refresh tokens ──────────────────────────────────────────

const insertRefreshToken = db.prepare(`
  INSERT INTO refresh_tokens (id, token, user_id, client_id, scopes, expires_at)
  VALUES (@id, @token, @userId, @clientId, @scopes, @expiresAt)
`);
const selectRefreshToken = db.prepare(
  'SELECT * FROM refresh_tokens WHERE token = ?',
);
const removeRefreshToken = db.prepare('DELETE FROM refresh_tokens WHERE id = ?');

export function addRefreshToken(rt: RefreshToken) {
  insertRefreshToken.run({
    id: rt.id,
    token: rt.token,
    userId: rt.userId,
    clientId: rt.clientId,
    scopes: JSON.stringify(rt.scopes),
    expiresAt: rt.expiresAt.toISOString(),
  });
}

export function findRefreshToken(token: string): RefreshToken | undefined {
  const row = selectRefreshToken.get(token) as Row | undefined;
  if (!row) return undefined;

  return {
    id: row.id as string,
    token: row.token as string,
    userId: row.user_id as string | null,
    clientId: row.client_id as string | null,
    scopes: JSON.parse(row.scopes as string),
    expiresAt: date(row.expires_at),
  };
}

export function deleteRefreshToken(id: string) {
  removeRefreshToken.run(id);
}

// ─── Categories ──────────────────────────────────────────────

const selectCategories = db.prepare('SELECT * FROM categories ORDER BY name');
const selectCategoryBySlug = db.prepare(
  'SELECT * FROM categories WHERE slug = ?',
);
const selectCategoriesForCourse = db.prepare(`
  SELECT c.* FROM categories c
  JOIN course_categories cc ON cc.category_id = c.id
  WHERE cc.course_id = ?
  ORDER BY c.name
`);
const insertCategory = db.prepare(
  'INSERT INTO categories (id, name, slug) VALUES (@id, @name, @slug)',
);

export function listCategories(): Category[] {
  return selectCategories.all() as Category[];
}

export function findCategoryBySlug(slug: string): Category | undefined {
  return selectCategoryBySlug.get(slug) as Category | undefined;
}

export function createCategory(data: { name: string; slug: string }): Category {
  const category: Category = {
    id: nextId('cat'),
    name: data.name,
    slug: data.slug,
  };
  insertCategory.run(category);
  return category;
}

// ─── Courses ─────────────────────────────────────────────────

const selectChaptersForCourse = db.prepare(
  'SELECT * FROM chapters WHERE course_id = ? ORDER BY position',
);
const selectCourseById = db.prepare('SELECT * FROM courses WHERE id = ?');
const selectCourseBySlug = db.prepare('SELECT * FROM courses WHERE slug = ?');
const insertCourse = db.prepare(`
  INSERT INTO courses (id, title, slug, is_published, purchase_count, created_at, updated_at)
  VALUES (@id, @title, @slug, 0, 0, @createdAt, @updatedAt)
`);
const removeCourse = db.prepare('DELETE FROM courses WHERE id = ?');
const clearCourseCategories = db.prepare(
  'DELETE FROM course_categories WHERE course_id = ?',
);
const linkCourseCategory = db.prepare(
  'INSERT OR IGNORE INTO course_categories (course_id, category_id) VALUES (?, ?)',
);

function toListItem(row: Row) {
  return {
    id: row.id as string,
    title: row.title as string,
    slug: row.slug as string,
    description: row.description as string | null,
    imageUrl: row.image_url as string | null,
    price: row.price as number | null,
    isPublished: bool(row.is_published),
    categories: selectCategoriesForCourse.all(row.id) as Category[],
    _count: {
      chapters: row.chapter_count as number,
      purchases: row.purchase_count as number,
    },
    createdAt: date(row.created_at),
  };
}

function toDetail(row: Row) {
  return {
    id: row.id as string,
    title: row.title as string,
    slug: row.slug as string,
    description: row.description as string | null,
    imageUrl: row.image_url as string | null,
    price: row.price as number | null,
    isPublished: bool(row.is_published),
    outcomes: row.outcomes as string | null,
    requirements: row.requirements as string | null,
    authorName: row.author_name as string | null,
    authorRole: row.author_role as string | null,
    categories: selectCategoriesForCourse.all(row.id) as Category[],
    chapters: (selectChaptersForCourse.all(row.id) as Row[]).map(toChapter),
    createdAt: date(row.created_at),
    updatedAt: date(row.updated_at),
  };
}

function toScalar(row: Row) {
  return {
    id: row.id as string,
    title: row.title as string,
    slug: row.slug as string,
    description: row.description as string | null,
    imageUrl: row.image_url as string | null,
    price: row.price as number | null,
    isPublished: bool(row.is_published),
    outcomes: row.outcomes as string | null,
    requirements: row.requirements as string | null,
    authorName: row.author_name as string | null,
    authorRole: row.author_role as string | null,
    createdAt: date(row.created_at),
    updatedAt: date(row.updated_at),
  };
}

export function listCourses(opts: {
  page: number;
  limit: number;
  categorySlug?: string | null;
  search?: string | null;
  isAdmin: boolean;
}) {
  const where: string[] = [];
  const params: unknown[] = [];

  if (!opts.isAdmin) {
    where.push('c.is_published = 1');
  }
  if (opts.categorySlug) {
    where.push(`c.id IN (
      SELECT cc.course_id FROM course_categories cc
      JOIN categories cat ON cat.id = cc.category_id
      WHERE cat.slug = ?
    )`);
    params.push(opts.categorySlug);
  }
  if (opts.search) {
    const needle = `%${opts.search.toLowerCase().replace(/[\\%_]/g, '\\$&')}%`;
    where.push(
      "(LOWER(c.title) LIKE ? ESCAPE '\\' OR LOWER(c.description) LIKE ? ESCAPE '\\')",
    );
    params.push(needle, needle);
  }

  const clause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

  const { total } = db
    .prepare(`SELECT COUNT(*) AS total FROM courses c ${clause}`)
    .get(...params) as { total: number };

  // DOJO-37: the route passes NaN through for `?page=abc` / `?limit=abc`.
  // Bail out with an empty page rather than binding NaN into LIMIT/OFFSET —
  // this keeps the documented (buggy) response shape instead of a 500.
  if (!Number.isFinite(opts.page) || !Number.isFinite(opts.limit)) {
    return { data: [], total };
  }

  const rows = db
    .prepare(
      `SELECT c.*, (
         SELECT COUNT(*) FROM chapters ch WHERE ch.course_id = c.id
       ) AS chapter_count
       FROM courses c
       ${clause}
       ORDER BY c.created_at DESC
       LIMIT ? OFFSET ?`,
    )
    .all(...params, opts.limit, (opts.page - 1) * opts.limit) as Row[];

  return { data: rows.map(toListItem), total };
}

export function findCourseById(id: string) {
  const row = selectCourseById.get(id) as Row | undefined;
  return row ? toDetail(row) : undefined;
}

// Slug lookups only ever back a uniqueness check, so they return the ids.
export function findCourseBySlug(slug: string) {
  return selectCourseBySlug.get(slug) as { id: string; slug: string } | undefined;
}

export function createCourse(data: { title: string; slug: string }) {
  const id = nextId('course');
  const now = new Date().toISOString();

  insertCourse.run({
    id,
    title: data.title,
    slug: data.slug,
    createdAt: now,
    updatedAt: now,
  });

  return toScalar(selectCourseById.get(id) as Row);
}

// Only these keys may be written from a request body — the in-memory version
// used Object.assign, which would happily set anything the caller sent.
const COURSE_COLUMNS: Record<string, string> = {
  title: 'title',
  slug: 'slug',
  description: 'description',
  imageUrl: 'image_url',
  price: 'price',
  isPublished: 'is_published',
  authorName: 'author_name',
  authorRole: 'author_role',
  purchaseCount: 'purchase_count',
};

const applyCourseUpdate = db.transaction(
  (id: string, data: Record<string, unknown>) => {
    const sets: string[] = [];
    const params: unknown[] = [];

    for (const [key, column] of Object.entries(COURSE_COLUMNS)) {
      if (!(key in data)) continue;
      const value = data[key];
      sets.push(`${column} = ?`);
      params.push(typeof value === 'boolean' ? (value ? 1 : 0) : value);
    }

    // outcomes/requirements arrive as arrays and are stored as JSON strings.
    for (const key of ['outcomes', 'requirements'] as const) {
      if (!Array.isArray(data[key])) continue;
      sets.push(`${key} = ?`);
      params.push(
        (data[key] as unknown[]).length > 0 ? JSON.stringify(data[key]) : null,
      );
    }

    sets.push('updated_at = ?');
    params.push(new Date().toISOString());

    db.prepare(`UPDATE courses SET ${sets.join(', ')} WHERE id = ?`).run(
      ...params,
      id,
    );

    if (Array.isArray(data.categoryIds)) {
      clearCourseCategories.run(id);
      for (const categoryId of data.categoryIds as string[]) {
        linkCourseCategory.run(id, categoryId);
      }
    }
  },
);

export function updateCourse(id: string, data: Record<string, unknown>) {
  if (!selectCourseById.get(id)) return undefined;

  applyCourseUpdate(id, data);

  return toScalar(selectCourseById.get(id) as Row);
}

export function deleteCourse(id: string): boolean {
  return removeCourse.run(id).changes > 0;
}

// ─── Posts ───────────────────────────────────────────────────

const selectPublishedPosts = db.prepare(
  'SELECT * FROM posts WHERE is_published = 1 ORDER BY published_at DESC',
);
const selectPostBySlug = db.prepare('SELECT * FROM posts WHERE slug = ?');
const selectPostById = db.prepare('SELECT * FROM posts WHERE id = ?');
const selectTagsForPost = db.prepare(`
  SELECT t.* FROM tags t
  JOIN post_tags pt ON pt.tag_id = t.id
  WHERE pt.post_id = ?
  ORDER BY t.name
`);
const insertPost = db.prepare(`
  INSERT INTO posts (id, title, slug, excerpt, content, image_url, is_published, published_at, created_at, updated_at)
  VALUES (@id, @title, @slug, @excerpt, @content, @imageUrl, @isPublished, @publishedAt, @createdAt, @updatedAt)
`);
const linkPostTag = db.prepare(
  'INSERT OR IGNORE INTO post_tags (post_id, tag_id) VALUES (?, ?)',
);

function toPostView(row: Row) {
  return {
    id: row.id as string,
    title: row.title as string,
    slug: row.slug as string,
    excerpt: row.excerpt as string | null,
    content: row.content as string | null,
    imageUrl: row.image_url as string | null,
    isPublished: bool(row.is_published),
    publishedAt: dateOrNull(row.published_at),
    tags: selectTagsForPost.all(row.id) as Tag[],
    createdAt: date(row.created_at),
    updatedAt: date(row.updated_at),
  };
}

export function listPosts() {
  return (selectPublishedPosts.all() as Row[]).map(toPostView);
}

export function findPostBySlug(slug: string) {
  return selectPostBySlug.get(slug) as { id: string; slug: string } | undefined;
}

const applyCreatePost = db.transaction(
  (post: Record<string, unknown>, tagIds: string[]) => {
    insertPost.run(post);
    for (const tagId of tagIds) {
      linkPostTag.run(post.id, tagId);
    }
  },
);

export function createPost(data: {
  title: string;
  slug: string;
  excerpt?: string | null;
  content?: string | null;
  imageUrl?: string | null;
  isPublished?: boolean;
  tagIds?: string[];
}) {
  const id = nextId('post');
  const now = new Date().toISOString();

  applyCreatePost(
    {
      id,
      title: data.title,
      slug: data.slug,
      excerpt: data.excerpt ?? null,
      content: data.content ?? null,
      imageUrl: data.imageUrl ?? null,
      isPublished: data.isPublished ? 1 : 0,
      publishedAt: data.isPublished ? now : null,
      createdAt: now,
      updatedAt: now,
    },
    data.tagIds ?? [],
  );

  return toPostView(selectPostById.get(id) as Row);
}
