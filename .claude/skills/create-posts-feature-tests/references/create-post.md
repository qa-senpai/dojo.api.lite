# POST /api/posts

## Business context

Dojo API powers a coding-bootcamp platform. Alongside paid courses, the platform runs a
public engineering blog used for content marketing and student engagement — release notes,
"getting started" tutorials, and course-announcement posts that drive signups.

`POST /api/posts` is how the instructor / content team authors a new article. It is
admin-only: `requireAdmin()` rejects anonymous callers and USER-role tokens alike, since
publishing to the public blog is an editorial action, not a student one. `title` (min 3
characters) is the only required field — everything else supports a draft-first workflow:
`excerpt`, `content`, and `imageUrl` are optional/nullable so a writer can reserve a post
before the body is finished, and `isPublished` defaults to `false` so new posts start as
drafts invisible to `GET /api/posts` until an editor flips them live. The URL-safe `slug` is
never supplied by the caller — it's derived from the title (`slugify(title)`) and deduped
with a `-${Date.now()}` suffix on collision, so two posts titled "Getting Started with
Next.js" can coexist without a 409. `tagIds` links the new post into the same tag taxonomy
used across the site (e.g. `typescript`, `nextjs`), which drives related-content and
topic-filtering UI on the blog's front end.

Getting the admin gate or the title-length validation wrong has real editorial consequences:
a missing auth check would let any authenticated student publish to the public blog, and
skipping the min-length check would let empty/placeholder titles ("a", "") reach the CMS and
render broken cards on the blog index.

## Endpoint

`POST /api/posts`

Auth: required — Bearer access token, ADMIN role only (`requireAdmin()` in
[src/lib/auth.ts](../../../../src/lib/auth.ts)). Missing, invalid, or non-admin tokens get
`401`.

## Payload

Request body:

```json
{
  "type": "object",
  "required": ["title"],
  "properties": {
    "title": {
      "type": "string",
      "minLength": 3,
      "example": "Getting Started with Next.js"
    },
    "excerpt": {
      "type": "string"
    },
    "content": {
      "type": "string"
    },
    "imageUrl": {
      "type": "string"
    },
    "tagIds": {
      "type": "array",
      "items": {
        "type": "string"
      }
    },
    "isPublished": {
      "type": "boolean",
      "default": false
    }
  }
}
```

Response body — `201 Created`, `Post`:

```json
{
  "type": "object",
  "properties": {
    "id": {
      "type": "string"
    },
    "title": {
      "type": "string",
      "example": "Getting Started with Next.js"
    },
    "slug": {
      "type": "string"
    },
    "excerpt": {
      "type": "string",
      "nullable": true
    },
    "content": {
      "type": "string",
      "nullable": true
    },
    "imageUrl": {
      "type": "string",
      "nullable": true
    },
    "isPublished": {
      "type": "boolean"
    },
    "publishedAt": {
      "type": "string",
      "format": "date-time",
      "nullable": true
    },
    "tags": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "id": {
            "type": "string"
          },
          "name": {
            "type": "string",
            "example": "TypeScript"
          },
          "slug": {
            "type": "string",
            "example": "typescript"
          }
        }
      }
    },
    "createdAt": {
      "type": "string",
      "format": "date-time"
    },
    "updatedAt": {
      "type": "string",
      "format": "date-time"
    }
  }
}
```

## Error responses

| Status | Body                                                | When                                                    |
| ------ | ---------------------------------------------------- | -------------------------------------------------------- |
| `400`  | `{ "error": "Title must be at least 3 characters" }` | `title` missing, non-string, or under 3 chars after trim |
| `401`  | `{ "error": "..." }`                                 | missing/invalid bearer token, or token is not ADMIN role |
