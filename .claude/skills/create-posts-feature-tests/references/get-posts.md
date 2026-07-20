# GET /api/posts

## Business context

Dojo API powers a coding-bootcamp platform. Alongside paid courses, the platform runs a
public engineering blog used for content marketing and student engagement — release notes,
"getting started" tutorials, and course-announcement posts that drive signups.

Only ADMIN users (instructors / content team) can author posts — `POST /api/posts` requires
an admin bearer token; anonymous or USER-role requests must be rejected. A title (min 3
chars) is the only required field; a URL-safe slug is derived from it automatically
(`slugify(title)`, deduped with a `-${Date.now()}` suffix on collision) so authors never
supply one directly. `excerpt`/`content`/`imageUrl` are optional and nullable, letting the
team save a draft (`isPublished: false`, the default) before the article body is ready.
`tagIds` links the post into the same tag taxonomy used elsewhere on the site (e.g.
`typescript`, `nextjs`), driving related-content and topic-filtering UI.

`GET /api/posts` is the public read side: anonymous visitors and search crawlers only ever
see published posts, while an admin token additionally sees drafts — the same
published-vs-draft visibility rule the platform applies to courses. Getting this filter
wrong would leak unfinished/embargoed posts (e.g. an announcement for a course that hasn't
launched yet) to the public site before the team is ready.

## Endpoint

`GET /api/posts`

Auth: none required (public). An admin bearer token additionally reveals unpublished drafts.

## Payload

Response body — `200 OK`, array of `Post`:

```json
{
  "type": "array",
  "items": {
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
}
```
