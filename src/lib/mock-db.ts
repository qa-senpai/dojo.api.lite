// In-memory data store — replaces Prisma/MariaDB for this demo build.
// Data resets whenever the process restarts.

export interface MockUser {
  id: string;
  email: string;
  name: string | null;
  hashedPassword: string;
  role: 'USER' | 'ADMIN';
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface MockOAuthClient {
  id: string;
  clientId: string;
  clientSecret: string; // hashed
  name: string;
  grants: string[];
  scopes: string[];
  isActive: boolean;
}

export interface MockRefreshToken {
  id: string;
  token: string;
  userId: string | null;
  clientId: string | null;
  scopes: string[];
  expiresAt: Date;
}

export interface MockCategory {
  id: string;
  name: string;
  slug: string;
}

export interface MockChapter {
  id: string;
  title: string;
  position: number;
  isPublished: boolean;
  isFree: boolean;
  videoUrl: string | null;
}

export interface MockCourse {
  id: string;
  title: string;
  slug: string;
  description: string | null;
  imageUrl: string | null;
  price: number | null;
  isPublished: boolean;
  authorName: string | null;
  authorRole: string | null;
  outcomes: string | null;
  requirements: string | null;
  categoryIds: string[];
  chapters: MockChapter[];
  purchaseCount: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface MockTag {
  id: string;
  name: string;
  slug: string;
}

export interface MockPost {
  id: string;
  title: string;
  slug: string;
  excerpt: string | null;
  content: string | null;
  imageUrl: string | null;
  isPublished: boolean;
  publishedAt: Date | null;
  tagIds: string[];
  createdAt: Date;
  updatedAt: Date;
}

let idCounter = 1000;
export function nextId(prefix: string): string {
  idCounter += 1;
  return `${prefix}_${idCounter}`;
}

// ─── Seed data (mirrors prisma/seed.ts) ──────────────────────

export const users: MockUser[] = [
  {
    id: 'user_admin',
    email: 'admin@dojo.api',
    name: 'Admin User',
    // password: Password1
    hashedPassword:
      '$2b$12$7ixkWfY5VUi7MjsL3KRKC.P8jAhJqXaTIA563g22bBu/anNLRqueS',
    role: 'ADMIN',
    isActive: true,
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01'),
  },
  {
    id: 'user_regular',
    email: 'user@dojo.api',
    name: 'Test User',
    // password: Password1
    hashedPassword:
      '$2b$12$7ixkWfY5VUi7MjsL3KRKC.P8jAhJqXaTIA563g22bBu/anNLRqueS',
    role: 'USER',
    isActive: true,
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01'),
  },
];

export const oauthClients: MockOAuthClient[] = [
  {
    id: 'client_seed_1',
    clientId: 'client_test_app',
    // secret: test-secret-do-not-use-in-production
    clientSecret:
      '$2b$12$TorXeTiYohKh5Oa8J7wVv.jnGQXPDh8/3FomgISd1H7e97sLNSdm2',
    name: 'Test Application',
    grants: ['client_credentials', 'refresh_token'],
    scopes: ['read', 'write'],
    isActive: true,
  },
];

export const refreshTokens: MockRefreshToken[] = [];

export const categories: MockCategory[] = [
  { id: 'cat_web', name: 'Web Development', slug: 'web-development' },
  { id: 'cat_mobile', name: 'Mobile Development', slug: 'mobile-development' },
  { id: 'cat_devops', name: 'DevOps', slug: 'devops' },
  { id: 'cat_data', name: 'Data Science', slug: 'data-science' },
];

export const courses: MockCourse[] = [
  {
    id: 'course_ts',
    title: 'Introduction to TypeScript',
    slug: 'introduction-to-typescript',
    description:
      'Learn TypeScript from scratch. This course covers types, interfaces, generics, and advanced patterns.',
    imageUrl: 'https://picsum.photos/seed/ts/800/400',
    price: 29.99,
    isPublished: true,
    authorName: 'Admin User',
    authorRole: 'Senior Developer',
    outcomes: JSON.stringify([
      'Understand TypeScript type system',
      'Use generics effectively',
      'Build type-safe APIs',
    ]),
    requirements: JSON.stringify([
      'Basic JavaScript knowledge',
      'Node.js installed',
    ]),
    categoryIds: ['cat_web'],
    chapters: [
      { id: 'ch_ts_1', title: 'Getting Started', position: 1, isPublished: true, isFree: true, videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' },
      { id: 'ch_ts_2', title: 'Basic Types', position: 2, isPublished: true, isFree: false, videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' },
      { id: 'ch_ts_3', title: 'Interfaces & Types', position: 3, isPublished: true, isFree: false, videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' },
      { id: 'ch_ts_4', title: 'Generics', position: 4, isPublished: true, isFree: false, videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' },
      { id: 'ch_ts_5', title: 'Advanced Patterns', position: 5, isPublished: false, isFree: false, videoUrl: null },
    ],
    purchaseCount: 12,
    createdAt: new Date('2026-01-05'),
    updatedAt: new Date('2026-01-05'),
  },
  {
    id: 'course_nextjs',
    title: 'Next.js API Development',
    slug: 'nextjs-api-development',
    description:
      'Build production-ready REST APIs with Next.js App Router, Prisma, and OAuth2.',
    imageUrl: 'https://picsum.photos/seed/nextjs/800/400',
    price: 49.99,
    isPublished: true,
    authorName: 'Admin User',
    authorRole: 'Full-Stack Developer',
    outcomes: null,
    requirements: null,
    categoryIds: ['cat_web'],
    chapters: [
      { id: 'ch_next_1', title: 'Chapter 1', position: 1, isPublished: true, isFree: true, videoUrl: null },
      { id: 'ch_next_2', title: 'Chapter 2', position: 2, isPublished: true, isFree: false, videoUrl: null },
      { id: 'ch_next_3', title: 'Chapter 3', position: 3, isPublished: true, isFree: false, videoUrl: null },
    ],
    purchaseCount: 5,
    createdAt: new Date('2026-01-10'),
    updatedAt: new Date('2026-01-10'),
  },
  {
    id: 'course_draft',
    title: 'Advanced DevOps Pipelines',
    slug: 'advanced-devops-pipelines',
    description: 'Draft course — not yet published, visible to admins only.',
    imageUrl: 'https://picsum.photos/seed/devops/800/400',
    price: 59.99,
    isPublished: false,
    authorName: 'Admin User',
    authorRole: 'DevOps Engineer',
    outcomes: null,
    requirements: null,
    categoryIds: ['cat_devops'],
    chapters: [],
    purchaseCount: 0,
    createdAt: new Date('2026-02-01'),
    updatedAt: new Date('2026-02-01'),
  },
];

export const tags: MockTag[] = [
  { id: 'tag_ts', name: 'TypeScript', slug: 'typescript' },
  { id: 'tag_next', name: 'Next.js', slug: 'nextjs' },
  { id: 'tag_tutorial', name: 'Tutorial', slug: 'tutorial' },
];

export const posts: MockPost[] = [
  {
    id: 'post_ts_intro',
    title: 'Getting Started with TypeScript',
    slug: 'getting-started-with-typescript',
    excerpt: 'A beginner-friendly guide to TypeScript.',
    content:
      '# Getting Started with TypeScript\n\nTypeScript adds static types to JavaScript...',
    imageUrl: null,
    isPublished: true,
    publishedAt: new Date('2026-01-15'),
    tagIds: ['tag_ts', 'tag_tutorial'],
    createdAt: new Date('2026-01-15'),
    updatedAt: new Date('2026-01-15'),
  },
];

// ─── Helpers used by route handlers ──────────────────────────

// Mirrors `prisma.course.findMany({ include: { categories, _count } })` —
// list view has categories + counts, but not the full chapters array.
function toListItem(course: MockCourse) {
  return {
    id: course.id,
    title: course.title,
    slug: course.slug,
    description: course.description,
    imageUrl: course.imageUrl,
    price: course.price,
    isPublished: course.isPublished,
    categories: categories.filter((c) => course.categoryIds.includes(c.id)),
    _count: {
      chapters: course.chapters.length,
      purchases: course.purchaseCount,
    },
    createdAt: course.createdAt,
  };
}

// Mirrors `prisma.course.findUnique({ include: { categories, chapters } })`.
function toDetail(course: MockCourse) {
  return {
    id: course.id,
    title: course.title,
    slug: course.slug,
    description: course.description,
    imageUrl: course.imageUrl,
    price: course.price,
    isPublished: course.isPublished,
    outcomes: course.outcomes,
    requirements: course.requirements,
    authorName: course.authorName,
    authorRole: course.authorRole,
    categories: categories.filter((c) => course.categoryIds.includes(c.id)),
    chapters: course.chapters,
    createdAt: course.createdAt,
    updatedAt: course.updatedAt,
  };
}

// Mirrors a bare `prisma.course.create()`/`update()` with no `include` —
// scalar fields only, no relations.
function toScalar(course: MockCourse) {
  return {
    id: course.id,
    title: course.title,
    slug: course.slug,
    description: course.description,
    imageUrl: course.imageUrl,
    price: course.price,
    isPublished: course.isPublished,
    outcomes: course.outcomes,
    requirements: course.requirements,
    authorName: course.authorName,
    authorRole: course.authorRole,
    createdAt: course.createdAt,
    updatedAt: course.updatedAt,
  };
}

export function findUserByEmail(email: string): MockUser | undefined {
  return users.find((u) => u.email === email);
}

export function findUserById(id: string): MockUser | undefined {
  return users.find((u) => u.id === id);
}

export function findClientByClientId(
  clientId: string,
): MockOAuthClient | undefined {
  return oauthClients.find((c) => c.clientId === clientId);
}

export function addRefreshToken(rt: MockRefreshToken) {
  refreshTokens.push(rt);
}

export function findRefreshToken(token: string): MockRefreshToken | undefined {
  return refreshTokens.find((rt) => rt.token === token);
}

export function deleteRefreshToken(id: string) {
  const idx = refreshTokens.findIndex((rt) => rt.id === id);
  if (idx !== -1) refreshTokens.splice(idx, 1);
}

export function listCourses(opts: {
  page: number;
  limit: number;
  categorySlug?: string | null;
  search?: string | null;
  isAdmin: boolean;
}) {
  let filtered = courses.slice();

  if (!opts.isAdmin) {
    filtered = filtered.filter((c) => c.isPublished);
  }
  if (opts.categorySlug) {
    const cat = categories.find((c) => c.slug === opts.categorySlug);
    filtered = cat
      ? filtered.filter((c) => c.categoryIds.includes(cat.id))
      : [];
  }
  if (opts.search) {
    const q = opts.search.toLowerCase();
    filtered = filtered.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.description?.toLowerCase().includes(q),
    );
  }

  filtered.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

  const total = filtered.length;
  const start = (opts.page - 1) * opts.limit;
  const page = filtered.slice(start, start + opts.limit).map(toListItem);

  return { data: page, total };
}

export function findCourseById(id: string) {
  const course = courses.find((c) => c.id === id);
  return course ? toDetail(course) : undefined;
}

export function findCourseBySlug(slug: string) {
  return courses.find((c) => c.slug === slug);
}

export function createCourse(data: { title: string; slug: string }) {
  const course: MockCourse = {
    id: nextId('course'),
    title: data.title,
    slug: data.slug,
    description: null,
    imageUrl: null,
    price: null,
    isPublished: false,
    authorName: null,
    authorRole: null,
    outcomes: null,
    requirements: null,
    categoryIds: [],
    chapters: [],
    purchaseCount: 0,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  courses.push(course);
  return toScalar(course);
}

export function updateCourse(id: string, data: Record<string, unknown>) {
  const course = courses.find((c) => c.id === id);
  if (!course) return undefined;

  const { categoryIds, outcomes, requirements, ...rest } = data;

  Object.assign(course, rest);
  if (Array.isArray(categoryIds)) {
    course.categoryIds = categoryIds as string[];
  }
  if (Array.isArray(outcomes)) {
    course.outcomes = outcomes.length > 0 ? JSON.stringify(outcomes) : null;
  }
  if (Array.isArray(requirements)) {
    course.requirements =
      requirements.length > 0 ? JSON.stringify(requirements) : null;
  }
  course.updatedAt = new Date();

  return toScalar(course);
}

export function deleteCourse(id: string): boolean {
  const idx = courses.findIndex((c) => c.id === id);
  if (idx === -1) return false;
  courses.splice(idx, 1);
  return true;
}

export function listCategories() {
  return categories.slice().sort((a, b) => a.name.localeCompare(b.name));
}

export function findCategoryBySlug(slug: string) {
  return categories.find((c) => c.slug === slug);
}

export function createCategory(data: {
  name: string;
  slug: string;
}): MockCategory {
  const category: MockCategory = {
    id: nextId('cat'),
    name: data.name,
    slug: data.slug,
  };
  categories.push(category);
  return category;
}

function toPostView(post: MockPost) {
  return {
    id: post.id,
    title: post.title,
    slug: post.slug,
    excerpt: post.excerpt,
    content: post.content,
    imageUrl: post.imageUrl,
    isPublished: post.isPublished,
    publishedAt: post.publishedAt,
    tags: tags.filter((t) => post.tagIds.includes(t.id)),
    createdAt: post.createdAt,
    updatedAt: post.updatedAt,
  };
}

export function listPosts() {
  return posts
    .filter((p) => p.isPublished)
    .sort(
      (a, b) => (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0),
    )
    .map(toPostView);
}

export function findPostBySlug(slug: string) {
  return posts.find((p) => p.slug === slug);
}

export function createPost(data: {
  title: string;
  slug: string;
  excerpt?: string | null;
  content?: string | null;
  imageUrl?: string | null;
  isPublished?: boolean;
  tagIds?: string[];
}) {
  const post: MockPost = {
    id: nextId('post'),
    title: data.title,
    slug: data.slug,
    excerpt: data.excerpt ?? null,
    content: data.content ?? null,
    imageUrl: data.imageUrl ?? null,
    isPublished: data.isPublished ?? false,
    publishedAt: data.isPublished ? new Date() : null,
    tagIds: data.tagIds ?? [],
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  posts.push(post);
  return toPostView(post);
}
