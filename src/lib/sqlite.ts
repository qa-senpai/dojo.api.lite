// SQLite connection, schema and seed.
//
// One file on disk (`DATABASE_PATH`, default `data/dojo.db`) so an external
// MCP server can point at the very same database the API writes to.
// The schema is created on first open; the seed only runs when the store is
// empty, so restarting the server no longer wipes the data.

import path from 'node:path';
import fs from 'node:fs';
import Database from 'better-sqlite3';

const DEFAULT_PATH = path.join(process.cwd(), 'data', 'dojo.db');

function openDatabase(): Database.Database {
  const file = process.env.DATABASE_PATH
    ? path.resolve(process.cwd(), process.env.DATABASE_PATH)
    : DEFAULT_PATH;

  fs.mkdirSync(path.dirname(file), { recursive: true });

  const database = new Database(file);
  // WAL lets the MCP server read while the dev server holds a write connection.
  database.pragma('journal_mode = WAL');
  database.pragma('foreign_keys = ON');

  migrate(database);
  seed(database);

  return database;
}

function migrate(database: Database.Database) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id              TEXT PRIMARY KEY,
      email           TEXT NOT NULL UNIQUE,
      name            TEXT,
      hashed_password TEXT NOT NULL,
      role            TEXT NOT NULL CHECK (role IN ('USER', 'ADMIN')),
      is_active       INTEGER NOT NULL DEFAULT 1,
      created_at      TEXT NOT NULL,
      updated_at      TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS oauth_clients (
      id            TEXT PRIMARY KEY,
      client_id     TEXT NOT NULL UNIQUE,
      client_secret TEXT NOT NULL,
      name          TEXT NOT NULL,
      grants        TEXT NOT NULL,
      scopes        TEXT NOT NULL,
      is_active     INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS refresh_tokens (
      id         TEXT PRIMARY KEY,
      token      TEXT NOT NULL UNIQUE,
      user_id    TEXT REFERENCES users (id) ON DELETE CASCADE,
      client_id  TEXT,
      scopes     TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS categories (
      id   TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE
    );

    CREATE TABLE IF NOT EXISTS courses (
      id             TEXT PRIMARY KEY,
      title          TEXT NOT NULL,
      slug           TEXT NOT NULL UNIQUE,
      description    TEXT,
      image_url      TEXT,
      price          REAL,
      is_published   INTEGER NOT NULL DEFAULT 0,
      author_name    TEXT,
      author_role    TEXT,
      outcomes       TEXT,
      requirements   TEXT,
      purchase_count INTEGER NOT NULL DEFAULT 0,
      created_at     TEXT NOT NULL,
      updated_at     TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS course_categories (
      course_id   TEXT NOT NULL REFERENCES courses (id) ON DELETE CASCADE,
      category_id TEXT NOT NULL REFERENCES categories (id) ON DELETE CASCADE,
      PRIMARY KEY (course_id, category_id)
    );

    CREATE TABLE IF NOT EXISTS chapters (
      id           TEXT PRIMARY KEY,
      course_id    TEXT NOT NULL REFERENCES courses (id) ON DELETE CASCADE,
      title        TEXT NOT NULL,
      position     INTEGER NOT NULL,
      is_published INTEGER NOT NULL DEFAULT 0,
      is_free      INTEGER NOT NULL DEFAULT 0,
      video_url    TEXT
    );

    CREATE TABLE IF NOT EXISTS tags (
      id   TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE
    );

    CREATE TABLE IF NOT EXISTS posts (
      id           TEXT PRIMARY KEY,
      title        TEXT NOT NULL,
      slug         TEXT NOT NULL UNIQUE,
      excerpt      TEXT,
      content      TEXT,
      image_url    TEXT,
      is_published INTEGER NOT NULL DEFAULT 0,
      published_at TEXT,
      created_at   TEXT NOT NULL,
      updated_at   TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS post_tags (
      post_id TEXT NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
      tag_id  TEXT NOT NULL REFERENCES tags (id) ON DELETE CASCADE,
      PRIMARY KEY (post_id, tag_id)
    );

    -- Replaces the module-level idCounter of the old in-memory store.
    CREATE TABLE IF NOT EXISTS id_counter (
      id    INTEGER PRIMARY KEY CHECK (id = 1),
      value INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_chapters_course ON chapters (course_id);
    CREATE INDEX IF NOT EXISTS idx_courses_published ON courses (is_published);
    CREATE INDEX IF NOT EXISTS idx_posts_published ON posts (is_published);
  `);

  database
    .prepare('INSERT OR IGNORE INTO id_counter (id, value) VALUES (1, 1000)')
    .run();
}

// password for both seeded users: Password1
const SEED_PASSWORD_HASH =
  '$2b$12$7ixkWfY5VUi7MjsL3KRKC.P8jAhJqXaTIA563g22bBu/anNLRqueS';
// secret: test-secret-do-not-use-in-production
const SEED_CLIENT_SECRET_HASH =
  '$2b$12$TorXeTiYohKh5Oa8J7wVv.jnGQXPDh8/3FomgISd1H7e97sLNSdm2';

function seed(database: Database.Database) {
  const { count } = database
    .prepare('SELECT COUNT(*) AS count FROM users')
    .get() as { count: number };

  if (count > 0) return;

  const insertUser = database.prepare(`
    INSERT INTO users (id, email, name, hashed_password, role, is_active, created_at, updated_at)
    VALUES (@id, @email, @name, @hashedPassword, @role, @isActive, @createdAt, @updatedAt)
  `);
  const insertClient = database.prepare(`
    INSERT INTO oauth_clients (id, client_id, client_secret, name, grants, scopes, is_active)
    VALUES (@id, @clientId, @clientSecret, @name, @grants, @scopes, @isActive)
  `);
  const insertCategory = database.prepare(
    'INSERT INTO categories (id, name, slug) VALUES (@id, @name, @slug)',
  );
  const insertCourse = database.prepare(`
    INSERT INTO courses (
      id, title, slug, description, image_url, price, is_published,
      author_name, author_role, outcomes, requirements, purchase_count,
      created_at, updated_at
    ) VALUES (
      @id, @title, @slug, @description, @imageUrl, @price, @isPublished,
      @authorName, @authorRole, @outcomes, @requirements, @purchaseCount,
      @createdAt, @updatedAt
    )
  `);
  const insertCourseCategory = database.prepare(
    'INSERT INTO course_categories (course_id, category_id) VALUES (?, ?)',
  );
  const insertChapter = database.prepare(`
    INSERT INTO chapters (id, course_id, title, position, is_published, is_free, video_url)
    VALUES (@id, @courseId, @title, @position, @isPublished, @isFree, @videoUrl)
  `);
  const insertTag = database.prepare(
    'INSERT INTO tags (id, name, slug) VALUES (@id, @name, @slug)',
  );
  const insertPost = database.prepare(`
    INSERT INTO posts (id, title, slug, excerpt, content, image_url, is_published, published_at, created_at, updated_at)
    VALUES (@id, @title, @slug, @excerpt, @content, @imageUrl, @isPublished, @publishedAt, @createdAt, @updatedAt)
  `);
  const insertPostTag = database.prepare(
    'INSERT INTO post_tags (post_id, tag_id) VALUES (?, ?)',
  );

  const rick = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';

  database.transaction(() => {
    insertUser.run({
      id: 'user_admin',
      email: 'admin@dojo.api',
      name: 'Admin User',
      hashedPassword: SEED_PASSWORD_HASH,
      role: 'ADMIN',
      isActive: 1,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
    insertUser.run({
      id: 'user_regular',
      email: 'user@dojo.api',
      name: 'Test User',
      hashedPassword: SEED_PASSWORD_HASH,
      role: 'USER',
      isActive: 1,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });

    insertClient.run({
      id: 'client_seed_1',
      clientId: 'client_test_app',
      clientSecret: SEED_CLIENT_SECRET_HASH,
      name: 'Test Application',
      grants: JSON.stringify(['client_credentials', 'refresh_token']),
      scopes: JSON.stringify(['read', 'write']),
      isActive: 1,
    });

    for (const category of [
      { id: 'cat_web', name: 'Web Development', slug: 'web-development' },
      { id: 'cat_mobile', name: 'Mobile Development', slug: 'mobile-development' },
      { id: 'cat_devops', name: 'DevOps', slug: 'devops' },
      { id: 'cat_data', name: 'Data Science', slug: 'data-science' },
    ]) {
      insertCategory.run(category);
    }

    insertCourse.run({
      id: 'course_ts',
      title: 'Introduction to TypeScript',
      slug: 'introduction-to-typescript',
      description:
        'Learn TypeScript from scratch. This course covers types, interfaces, generics, and advanced patterns.',
      imageUrl: 'https://picsum.photos/seed/ts/800/400',
      price: 29.99,
      isPublished: 1,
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
      purchaseCount: 12,
      createdAt: '2026-01-05T00:00:00.000Z',
      updatedAt: '2026-01-05T00:00:00.000Z',
    });
    insertCourseCategory.run('course_ts', 'cat_web');
    for (const chapter of [
      { id: 'ch_ts_1', title: 'Getting Started', position: 1, isPublished: 1, isFree: 1, videoUrl: rick },
      { id: 'ch_ts_2', title: 'Basic Types', position: 2, isPublished: 1, isFree: 0, videoUrl: rick },
      { id: 'ch_ts_3', title: 'Interfaces & Types', position: 3, isPublished: 1, isFree: 0, videoUrl: rick },
      { id: 'ch_ts_4', title: 'Generics', position: 4, isPublished: 1, isFree: 0, videoUrl: rick },
      { id: 'ch_ts_5', title: 'Advanced Patterns', position: 5, isPublished: 0, isFree: 0, videoUrl: null },
    ]) {
      insertChapter.run({ ...chapter, courseId: 'course_ts' });
    }

    insertCourse.run({
      id: 'course_nextjs',
      title: 'Next.js API Development',
      slug: 'nextjs-api-development',
      description:
        'Build production-ready REST APIs with Next.js App Router, Prisma, and OAuth2.',
      imageUrl: 'https://picsum.photos/seed/nextjs/800/400',
      price: 49.99,
      isPublished: 1,
      authorName: 'Admin User',
      authorRole: 'Full-Stack Developer',
      outcomes: null,
      requirements: null,
      purchaseCount: 5,
      createdAt: '2026-01-10T00:00:00.000Z',
      updatedAt: '2026-01-10T00:00:00.000Z',
    });
    insertCourseCategory.run('course_nextjs', 'cat_web');
    for (const chapter of [
      { id: 'ch_next_1', title: 'Chapter 1', position: 1, isPublished: 1, isFree: 1, videoUrl: null },
      { id: 'ch_next_2', title: 'Chapter 2', position: 2, isPublished: 1, isFree: 0, videoUrl: null },
      { id: 'ch_next_3', title: 'Chapter 3', position: 3, isPublished: 1, isFree: 0, videoUrl: null },
    ]) {
      insertChapter.run({ ...chapter, courseId: 'course_nextjs' });
    }

    insertCourse.run({
      id: 'course_draft',
      title: 'Advanced DevOps Pipelines',
      slug: 'advanced-devops-pipelines',
      description: 'Draft course — not yet published, visible to admins only.',
      imageUrl: 'https://picsum.photos/seed/devops/800/400',
      price: 59.99,
      isPublished: 0,
      authorName: 'Admin User',
      authorRole: 'DevOps Engineer',
      outcomes: null,
      requirements: null,
      purchaseCount: 0,
      createdAt: '2026-02-01T00:00:00.000Z',
      updatedAt: '2026-02-01T00:00:00.000Z',
    });
    insertCourseCategory.run('course_draft', 'cat_devops');

    for (const tag of [
      { id: 'tag_ts', name: 'TypeScript', slug: 'typescript' },
      { id: 'tag_next', name: 'Next.js', slug: 'nextjs' },
      { id: 'tag_tutorial', name: 'Tutorial', slug: 'tutorial' },
    ]) {
      insertTag.run(tag);
    }

    insertPost.run({
      id: 'post_ts_intro',
      title: 'Getting Started with TypeScript',
      slug: 'getting-started-with-typescript',
      excerpt: 'A beginner-friendly guide to TypeScript.',
      content:
        '# Getting Started with TypeScript\n\nTypeScript adds static types to JavaScript...',
      imageUrl: null,
      isPublished: 1,
      publishedAt: '2026-01-15T00:00:00.000Z',
      createdAt: '2026-01-15T00:00:00.000Z',
      updatedAt: '2026-01-15T00:00:00.000Z',
    });
    insertPostTag.run('post_ts_intro', 'tag_ts');
    insertPostTag.run('post_ts_intro', 'tag_tutorial');
  })();
}

// Next dev re-evaluates modules on hot reload; without this each reload would
// open (and leak) another connection to the same file.
const globalForDb = globalThis as unknown as {
  __dojoDb?: Database.Database;
};

export const db = globalForDb.__dojoDb ?? openDatabase();

if (process.env.NODE_ENV !== 'production') {
  globalForDb.__dojoDb = db;
}
