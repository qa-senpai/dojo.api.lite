# Dojo API — Lite: Feature Backlog

**10 epics · 43 stories · 168 story points**

| Epic | Title | Priority | Stories | Points |
| --- | --- | --- | --- | --- |
| EPIC-1 | Chapters & Curriculum Management | Highest | 5 | 19 |
| EPIC-2 | Purchases & Paid Access | Highest | 4 | 16 |
| EPIC-3 | Promo Codes & Discounts | Medium | 2 | 10 |
| EPIC-4 | Learning Progress | High | 3 | 9 |
| EPIC-5 | Tags & Content Discovery | High | 4 | 13 |
| EPIC-6 | Blog Content Lifecycle | Medium | 4 | 13 |
| EPIC-7 | User & Admin Management | High | 4 | 14 |
| EPIC-8 | Auth Hardening & OAuth Client Management | Highest | 7 | 33 |
| EPIC-9 | Media, Uploads & Attachments | Medium | 3 | 13 |
| EPIC-10 | Platform Quality & Observability | High | 7 | 28 |

## EPIC-1 — Chapters & Curriculum Management

_As a course author I want full control over the chapter structure of a course so that I can build and reorder the curriculum without touching seed data._

**Priority:** Highest · **Labels:** chapters,curriculum

**Definition of done**

- Chapters are a first-class resource with their own CRUD endpoints.
- Chapter ordering is persisted and returned deterministically.
- Unpublished chapters are hidden from non-admin callers.

### DOJO-1 — List chapters of a course

> As an API consumer I want to GET the chapters of a course so that I can render the curriculum without loading the whole course detail payload.

**Acceptance criteria**

- Given a published course, when an anonymous user calls GET /api/courses/{courseId}/chapters, then only chapters with isPublished=true are returned, sorted by position ascending.
- Given the same course, when an ADMIN calls the endpoint, then unpublished chapters are included.
- Given an unknown courseId, then 404 with code COURSE_NOT_FOUND is returned.
- Response items expose id, title, position, isPublished, isFree and videoUrl.

**Endpoints:** `GET /api/courses/{courseId}/chapters`  
**Priority:** Highest · **Points:** 3 · **Depends on:** — · **Labels:** chapters,read

### DOJO-2 — Create a chapter

> As a course author I want to POST a new chapter so that I can extend a course curriculum.

**Acceptance criteria**

- Given an ADMIN token and a valid body {title}, when POST /api/courses/{courseId}/chapters is called, then 201 is returned with the created chapter and position set to max(position)+1.
- Given a USER token, then 403 FORBIDDEN is returned.
- Given a missing token, then 401 is returned by the proxy.
- Given an empty title, then 400 with a Zod field-level error is returned.
- New chapters default to isPublished=false and isFree=false.

**Endpoints:** `POST /api/courses/{courseId}/chapters`  
**Priority:** Highest · **Points:** 3 · **Depends on:** DOJO-1 · **Labels:** chapters,write

### DOJO-3 — Update and delete a chapter

> As a course author I want to PATCH and DELETE a chapter so that I can correct or remove curriculum items.

**Acceptance criteria**

- PATCH accepts a partial body of title, isPublished, isFree, videoUrl and returns the updated chapter.
- DELETE returns 204 and the chapter disappears from subsequent GETs.
- Deleting the last published chapter of a published course returns 409 COURSE_WOULD_HAVE_NO_CONTENT.
- Both operations require ADMIN; USER receives 403.
- Unknown chapterId returns 404 CHAPTER_NOT_FOUND.

**Endpoints:** `PATCH /api/courses/{courseId}/chapters/{chapterId}, DELETE /api/courses/{courseId}/chapters/{chapterId}`  
**Priority:** High · **Points:** 5 · **Depends on:** DOJO-2 · **Labels:** chapters,write

### DOJO-4 — Reorder chapters

> As a course author I want to reorder chapters in one request so that drag-and-drop in the UI persists atomically.

**Acceptance criteria**

- Given a body {items:[{id, position}]}, when PUT /api/courses/{courseId}/chapters/reorder is called by an ADMIN, then all positions are updated in one operation and 200 returns the reordered list.
- Given a payload referencing a chapter from another course, then 400 CHAPTER_NOT_IN_COURSE is returned and nothing is changed.
- Given duplicate positions in the payload, then 400 DUPLICATE_POSITION is returned.
- Positions are normalised to a contiguous 1..n sequence after the update.

**Endpoints:** `PUT /api/courses/{courseId}/chapters/reorder`  
**Priority:** High · **Points:** 5 · **Depends on:** DOJO-3 · **Labels:** chapters,write

### DOJO-5 — Course publish validation

> As a platform owner I want publishing blocked for incomplete courses so that learners never see empty paid content.

**Acceptance criteria**

- Given a course with no published chapter, when an ADMIN PATCHes isPublished=true, then 409 COURSE_NOT_PUBLISHABLE is returned with a reasons array.
- Publishing requires title, description, imageUrl, price and at least one published chapter.
- Unpublishing is always allowed.
- A published course that later loses all published chapters is automatically flagged in the response as needsAttention=true.

**Endpoints:** `PATCH /api/courses/{courseId}`  
**Priority:** High · **Points:** 3 · **Depends on:** DOJO-2 · **Labels:** courses,validation

## EPIC-2 — Purchases & Paid Access

_As a platform owner I want learners to purchase courses so that paid content is monetised and access-controlled._

**Priority:** Highest · **Labels:** purchases,monetisation

**Definition of done**

- A learner can create a purchase for a published course.
- Paid chapters are only readable by users with a completed purchase.
- Purchase history is queryable per user.

### DOJO-6 — Purchase a course

> As a learner I want to purchase a published course so that I unlock its paid chapters.

**Acceptance criteria**

- Given an authenticated USER and a published, priced course, when POST /api/courses/{courseId}/purchase is called, then 201 returns a purchase with id, courseId, userId, amount and status=COMPLETED.
- Purchasing the same course twice returns 409 ALREADY_PURCHASED.
- Purchasing an unpublished course returns 404 for USER and 409 COURSE_NOT_PUBLISHED for ADMIN.
- Purchasing a course with price=null returns 409 COURSE_NOT_PURCHASABLE.
- The course purchaseCount increases by one.

**Endpoints:** `POST /api/courses/{courseId}/purchase`  
**Priority:** Highest · **Points:** 5 · **Depends on:** EPIC-1 · **Labels:** purchases

### DOJO-7 — List my purchases

> As a learner I want to see my purchase history so that I know what I own and what I paid.

**Acceptance criteria**

- GET /api/purchases returns only the caller's purchases, newest first, with embedded course summary (id, title, slug, imageUrl).
- An ADMIN calling GET /api/purchases?userId=... sees another user's purchases; a USER passing userId receives 403.
- Pagination via page and limit with the standard envelope.
- Anonymous calls return 401.

**Endpoints:** `GET /api/purchases`  
**Priority:** High · **Points:** 3 · **Depends on:** DOJO-6 · **Labels:** purchases,read

### DOJO-8 — Enforce paid chapter access

> As a platform owner I want paid chapter content gated so that only purchasers can watch it.

**Acceptance criteria**

- Given a chapter with isFree=false and no purchase, when a USER requests it, then 402 PAYMENT_REQUIRED is returned and videoUrl is omitted.
- Given a completed purchase, then the full chapter including videoUrl is returned.
- Chapters with isFree=true are readable by anonymous callers.
- ADMIN always receives the full payload.
- GET /api/courses/{courseId} includes hasAccess and isPurchased booleans for the caller.

**Endpoints:** `GET /api/courses/{courseId}/chapters/{chapterId}`  
**Priority:** Highest · **Points:** 5 · **Depends on:** DOJO-6 · **Labels:** purchases,authorization

### DOJO-9 — Refund a purchase

> As a support agent I want to refund a purchase so that a learner can be reimbursed and access revoked.

**Acceptance criteria**

- Given an ADMIN and an existing purchase, when POST /api/purchases/{id}/refund is called, then status becomes REFUNDED and 200 is returned.
- Refunding an already refunded purchase returns 409 ALREADY_REFUNDED.
- After a refund the learner loses access to paid chapters.
- Refunds outside a configurable window (default 14 days) return 422 REFUND_WINDOW_EXPIRED.
- A USER calling the endpoint receives 403.

**Endpoints:** `POST /api/purchases/{id}/refund`  
**Priority:** Low · **Points:** 3 · **Depends on:** DOJO-8 · **Labels:** purchases,admin

## EPIC-3 — Promo Codes & Discounts

_As a marketing manager I want to issue discount codes so that I can run campaigns without changing course prices._

**Priority:** Medium · **Labels:** promo,monetisation

**Definition of done**

- Admins can CRUD promo codes with validity windows and usage limits.
- A valid code reduces the price at checkout; an invalid one returns a typed error.

### DOJO-10 — Manage promo codes

> As a marketing manager I want to CRUD promo codes so that I can run time-boxed campaigns.

**Acceptance criteria**

- ADMIN can create a code with code, discountPercent (1-100) or discountAmount, validFrom, validUntil, maxUses.
- Exactly one of discountPercent or discountAmount must be present, otherwise 400.
- Codes are unique case-insensitively; duplicates return 409 CODE_EXISTS.
- GET /api/promo-codes lists codes with usedCount; USER receives 403.
- DELETE soft-deletes so historical purchases keep their reference.

**Endpoints:** `POST /api/promo-codes, GET /api/promo-codes, PATCH /api/promo-codes/{id}, DELETE /api/promo-codes/{id}`  
**Priority:** Medium · **Points:** 5 · **Depends on:** EPIC-2 · **Labels:** promo,admin

### DOJO-11 — Validate and apply a promo code

> As a learner I want to apply a promo code at checkout so that I pay a reduced price.

**Acceptance criteria**

- POST /api/promo-codes/validate with {code, courseId} returns the original price, discount and final price without creating a purchase.
- An expired, not-yet-active or exhausted code returns 422 with codes PROMO_EXPIRED, PROMO_NOT_ACTIVE, PROMO_USAGE_EXCEEDED respectively.
- An unknown code returns 404 PROMO_NOT_FOUND.
- Passing promoCode to POST /api/courses/{id}/purchase stores the applied code and discounted amount and increments usedCount.
- A code cannot be used twice by the same user.

**Endpoints:** `POST /api/promo-codes/validate, POST /api/courses/{courseId}/purchase`  
**Priority:** Medium · **Points:** 5 · **Depends on:** DOJO-10 · **Labels:** promo,checkout

## EPIC-4 — Learning Progress

_As a learner I want my progress tracked per chapter so that I can resume where I stopped and see completion percentage._

**Priority:** High · **Labels:** progress,learner

**Definition of done**

- Chapter completion can be toggled.
- Course-level progress percentage is derived, not stored twice.
- Progress is private to the owning user.

### DOJO-12 — Mark chapter progress

> As a learner I want to mark a chapter completed so that my progress is recorded.

**Acceptance criteria**

- PUT /api/progress/chapters/{chapterId} with {isCompleted:true|false} returns 200 with the stored progress record.
- Progress is scoped to the authenticated user; a user can never read or write another user's progress.
- Marking progress on a paid chapter without access returns 402.
- Repeated identical calls are idempotent and do not duplicate records.
- Anonymous calls return 401.

**Endpoints:** `PUT /api/progress/chapters/{chapterId}`  
**Priority:** High · **Points:** 3 · **Depends on:** EPIC-1 · **Labels:** progress

### DOJO-13 — Course progress summary

> As a learner I want a progress percentage per course so that I can see how much is left.

**Acceptance criteria**

- GET /api/progress/courses/{courseId} returns completedChapters, totalChapters and percentage rounded to an integer.
- Only published chapters count towards the total.
- A course with zero published chapters returns percentage=0 without dividing by zero.
- The value is derived on read, not stored.
- GET /api/courses returns progress for authenticated callers who purchased the course.

**Endpoints:** `GET /api/progress/courses/{courseId}`  
**Priority:** High · **Points:** 3 · **Depends on:** DOJO-12 · **Labels:** progress

### DOJO-14 — Continue learning

> As a learner I want to resume at the next incomplete chapter so that I do not have to search for my place.

**Acceptance criteria**

- GET /api/progress/continue returns the most recently touched course plus its next incomplete published chapter.
- A learner with no progress receives 200 with data=null rather than 404.
- A fully completed course is excluded from the result.
- The response includes courseId, courseTitle, chapterId, chapterTitle and percentage.

**Endpoints:** `GET /api/progress/continue`  
**Priority:** Low · **Points:** 3 · **Depends on:** DOJO-13 · **Labels:** progress,ux

## EPIC-5 — Tags & Content Discovery

_As a visitor I want to search, filter and sort content so that I can find relevant courses and posts quickly._

**Priority:** High · **Labels:** discovery,search

**Definition of done**

- Tags are a managed resource.
- Courses and posts support search, filter, sort and pagination with a consistent contract.

### DOJO-15 — Manage tags

> As an editor I want to CRUD tags so that posts can be classified consistently.

**Acceptance criteria**

- ADMIN can create a tag with name and auto-generated unique slug.
- GET /api/tags is public and returns tags sorted by name with a postCount per tag.
- Creating a tag with an existing slug returns 409 TAG_EXISTS.
- DELETE removes the tag and detaches it from posts without deleting the posts.
- USER receives 403 on all write operations.

**Endpoints:** `GET /api/tags, POST /api/tags, PATCH /api/tags/{id}, DELETE /api/tags/{id}`  
**Priority:** High · **Points:** 3 · **Depends on:** — · **Labels:** tags,cms

### DOJO-16 — Category update and delete

> As an administrator I want to rename and remove categories so that the taxonomy stays clean.

**Acceptance criteria**

- PATCH /api/categories/{id} updates name and regenerates slug, returning 200.
- DELETE /api/categories/{id} returns 409 CATEGORY_IN_USE when courses reference it.
- DELETE with ?force=true detaches the category from courses and then deletes it.
- Both endpoints require ADMIN.
- Unknown id returns 404 CATEGORY_NOT_FOUND.

**Endpoints:** `PATCH /api/categories/{id}, DELETE /api/categories/{id}`  
**Priority:** Medium · **Points:** 3 · **Depends on:** — · **Labels:** categories,admin

### DOJO-17 — Advanced course filtering and sorting

> As a visitor I want to filter and sort the course catalogue so that I can narrow results to what I want to buy.

**Acceptance criteria**

- GET /api/courses accepts sort=createdAt|price|title|popularity and order=asc|desc, defaulting to createdAt desc.
- Accepts minPrice, maxPrice, isFree=true and multiple category slugs via repeated category params.
- Invalid sort or order values return 400 with the allowed values listed.
- Filters combine with the existing search param using AND semantics.
- Unpublished courses remain excluded for non-admin callers regardless of filters.

**Endpoints:** `GET /api/courses`  
**Priority:** High · **Points:** 5 · **Depends on:** — · **Labels:** discovery,courses

### DOJO-18 — Fetch a course by slug

> As a front-end developer I want to fetch a course by its slug so that URLs stay human-readable.

**Acceptance criteria**

- GET /api/courses/slug/{slug} returns the same detail projection as GET by id.
- An unpublished course returns 404 for anonymous and USER callers, 200 for ADMIN.
- An unknown slug returns 404 COURSE_NOT_FOUND.
- Slug lookup is case-insensitive.

**Endpoints:** `GET /api/courses/slug/{slug}`  
**Priority:** Medium · **Points:** 2 · **Depends on:** — · **Labels:** courses,read

## EPIC-6 — Blog Content Lifecycle

_As an editor I want a full authoring lifecycle for posts so that content can be drafted, scheduled and retired._

**Priority:** Medium · **Labels:** posts,cms

**Definition of done**

- Posts support read/update/delete by slug.
- Draft, scheduled and published states are distinguishable.
- Only published posts are visible anonymously.

### DOJO-19 — Read a single post

> As a reader I want to open one post by slug so that I can read the full article.

**Acceptance criteria**

- GET /api/posts/{slug} returns the post with its tags array and content.
- An unpublished post returns 404 for anonymous and USER, 200 for ADMIN.
- An unknown slug returns 404 POST_NOT_FOUND.
- The response includes publishedAt in ISO 8601.

**Endpoints:** `GET /api/posts/{slug}`  
**Priority:** High · **Points:** 2 · **Depends on:** — · **Labels:** posts,read

### DOJO-20 — Update and delete a post

> As an editor I want to edit and remove posts so that content stays accurate.

**Acceptance criteria**

- PATCH /api/posts/{slug} accepts a partial body of title, excerpt, content, imageUrl, isPublished and tagIds.
- Setting isPublished=true for the first time sets publishedAt to now; setting it false leaves publishedAt untouched.
- Changing the title does not silently change the slug unless slug is passed explicitly.
- DELETE returns 204 and the post is no longer listed.
- Both require ADMIN; USER receives 403.

**Endpoints:** `PATCH /api/posts/{slug}, DELETE /api/posts/{slug}`  
**Priority:** Medium · **Points:** 5 · **Depends on:** DOJO-19 · **Labels:** posts,cms

### DOJO-21 — Post listing filters and drafts

> As an editor I want to list drafts and filter posts so that I can manage the editorial pipeline.

**Acceptance criteria**

- GET /api/posts supports page, limit, tag and search params with the standard pagination envelope.
- GET /api/posts?status=draft|published|all is honoured for ADMIN only; non-admins always get published posts.
- A USER passing status=draft receives published posts, not 403, so the public contract stays stable.
- Results are sorted by publishedAt desc with createdAt as tie-breaker.

**Endpoints:** `GET /api/posts`  
**Priority:** Medium · **Points:** 3 · **Depends on:** DOJO-15 · **Labels:** posts,discovery

### DOJO-22 — Schedule post publication

> As an editor I want to schedule a post so that it becomes public at a chosen time.

**Acceptance criteria**

- A post accepts publishedAt in the future while isPublished=true, and stays hidden from public listings until that time passes.
- Passing a past publishedAt publishes immediately.
- GET /api/posts?status=scheduled lists future-dated posts for ADMIN.
- The scheduling check happens on read, so no background job is required.

**Endpoints:** `PATCH /api/posts/{slug}, GET /api/posts`  
**Priority:** Low · **Points:** 3 · **Depends on:** DOJO-20 · **Labels:** posts,scheduling

## EPIC-7 — User & Admin Management

_As an administrator I want to manage the user base so that I can grant roles, deactivate accounts and support users._

**Priority:** High · **Labels:** admin,users

**Definition of done**

- Admins can list, filter and update users.
- Users can read and update their own profile.
- Role changes are audited.

### DOJO-23 — List and filter users

> As an administrator I want to browse the user base so that I can support and moderate accounts.

**Acceptance criteria**

- GET /api/admin/users returns paginated users without hashedPassword.
- Supports search over email and name, role filter and isActive filter.
- Requires ADMIN; USER receives 403 and anonymous receives 401.
- Each item includes purchaseCount and createdAt.
- Default page size is 20, maximum 100; limit above the maximum returns 400.

**Endpoints:** `GET /api/admin/users`  
**Priority:** High · **Points:** 3 · **Depends on:** — · **Labels:** admin,users

### DOJO-24 — Update user role and status

> As an administrator I want to change a user's role or deactivate them so that access matches reality.

**Acceptance criteria**

- PATCH /api/admin/users/{id} accepts role and isActive.
- An admin cannot demote or deactivate their own account; 409 CANNOT_MODIFY_SELF is returned.
- Deactivating a user invalidates their refresh tokens immediately.
- A deactivated user's existing access token is rejected by requireAuth with 401 ACCOUNT_DISABLED.
- Every change writes an audit entry.

**Endpoints:** `PATCH /api/admin/users/{id}`  
**Priority:** High · **Points:** 5 · **Depends on:** DOJO-23 · **Labels:** admin,users,security

### DOJO-25 — Own profile read and update

> As a user I want to view and edit my profile so that my name and email are current.

**Acceptance criteria**

- GET /api/users/me returns id, email, name, role, isActive and createdAt for the token subject.
- PATCH /api/users/me allows changing name and email only; attempts to change role or isActive are rejected with 400 FIELD_NOT_EDITABLE.
- Changing email to one already registered returns 409 EMAIL_TAKEN.
- A client_credentials token calling /api/users/me returns 403 USER_TOKEN_REQUIRED.

**Endpoints:** `GET /api/users/me, PATCH /api/users/me`  
**Priority:** High · **Points:** 3 · **Depends on:** — · **Labels:** users,profile

### DOJO-26 — Change own password

> As a user I want to change my password so that I can rotate a compromised credential.

**Acceptance criteria**

- POST /api/users/me/password requires currentPassword and newPassword.
- A wrong currentPassword returns 401 INVALID_CREDENTIALS.
- newPassword must satisfy the existing registration policy, otherwise 400.
- On success all refresh tokens of the user are revoked and 204 is returned.
- The new password is hashed with bcrypt at the same cost factor as registration.

**Endpoints:** `POST /api/users/me/password`  
**Priority:** High · **Points:** 3 · **Depends on:** DOJO-25 · **Labels:** users,security

## EPIC-8 — Auth Hardening & OAuth Client Management

_As a security owner I want the auth surface hardened so that the API resists credential attacks and token abuse._

**Priority:** Highest · **Labels:** security,auth

**Definition of done**

- Logout/revocation, password reset, email verification and rate limiting exist.
- OAuth clients are manageable at runtime.
- Scopes are actually enforced.

### DOJO-27 — Logout and token revocation

> As a user I want to log out so that my refresh token can no longer be used.

**Acceptance criteria**

- POST /api/auth/logout with a refresh token in the body deletes it and returns 204.
- An unknown or already deleted token also returns 204 so the endpoint does not leak token existence.
- POST /api/oauth/revoke implements RFC 7009 and accepts token and optional token_type_hint.
- After revocation a refresh_token grant with that token returns 400 invalid_grant.
- Access tokens remain valid until expiry; this is documented explicitly.

**Endpoints:** `POST /api/auth/logout, POST /api/oauth/revoke`  
**Priority:** Highest · **Points:** 3 · **Depends on:** — · **Labels:** auth,security

### DOJO-28 — Password reset flow

> As a user who forgot their password I want to reset it by email so that I can regain access.

**Acceptance criteria**

- POST /api/auth/forgot-password always returns 202 regardless of whether the email exists, to prevent enumeration.
- A single-use reset token is generated with a 30 minute expiry.
- POST /api/auth/reset-password with token and newPassword sets the new hash, consumes the token and revokes all refresh tokens.
- An expired or reused token returns 400 INVALID_RESET_TOKEN.
- For this lite build the token is returned in the response body and this is called out as test-only behaviour.

**Endpoints:** `POST /api/auth/forgot-password, POST /api/auth/reset-password`  
**Priority:** High · **Points:** 5 · **Depends on:** DOJO-26 · **Labels:** auth,security

### DOJO-29 — Email verification

> As a platform owner I want new registrations verified so that accounts map to real addresses.

**Acceptance criteria**

- Registration creates the user with isEmailVerified=false and issues a verification token.
- POST /api/auth/verify-email with a valid token flips the flag and returns 200.
- An unverified user can obtain a token but receives 403 EMAIL_NOT_VERIFIED on purchase endpoints.
- POST /api/auth/resend-verification is rate limited to 3 requests per hour per address.
- Already verified tokens return 409 ALREADY_VERIFIED.

**Endpoints:** `POST /api/auth/verify-email, POST /api/auth/resend-verification`  
**Priority:** Medium · **Points:** 5 · **Depends on:** DOJO-28 · **Labels:** auth,onboarding

### DOJO-30 — Rate limit the token endpoint

> As a security owner I want brute-force protection on login so that credential stuffing is impractical.

**Acceptance criteria**

- POST /api/oauth/token allows at most 10 failed attempts per IP per 15 minutes, then returns 429.
- The 429 response carries Retry-After and X-RateLimit-Remaining headers.
- Successful authentications reset the counter for that identifier.
- Limits are keyed on IP plus username so one attacker cannot lock out a whole IP range.
- Rate limit state lives in the in-memory store and is documented as resetting on restart.

**Endpoints:** `POST /api/oauth/token`  
**Priority:** Highest · **Points:** 5 · **Depends on:** — · **Labels:** security,rate-limiting

### DOJO-31 — Refresh token rotation with reuse detection

> As a security owner I want stolen refresh tokens detected so that a leaked token cannot be replayed.

**Acceptance criteria**

- Rotating a refresh token stores the previous token id in a consumed list.
- Presenting an already consumed token returns 400 invalid_grant and revokes the entire token family for that user.
- The response documents that all sessions of the user are terminated.
- Refresh tokens expire after 30 days and expired tokens return 400 invalid_grant.
- A regression test covers the rotate-then-replay scenario.

**Endpoints:** `POST /api/oauth/token`  
**Priority:** Highest · **Points:** 5 · **Depends on:** DOJO-27 · **Labels:** security,oauth

### DOJO-32 — Enforce OAuth scopes

> As an API owner I want scopes enforced so that a read-only client cannot mutate data.

**Acceptance criteria**

- A requireScope helper rejects tokens lacking the required scope with 403 INSUFFICIENT_SCOPE.
- All write endpoints require the write scope; read endpoints require read.
- The WWW-Authenticate header names the missing scope per RFC 6750.
- The scope requested in a client_credentials grant is validated against the client's allowed scopes; unsupported values return 400 invalid_scope.
- User tokens receive read and write by default so existing behaviour is unchanged.

**Endpoints:** `cross-cutting, POST /api/oauth/token`  
**Priority:** High · **Points:** 5 · **Depends on:** — · **Labels:** security,oauth

### DOJO-33 — Manage OAuth clients

> As an administrator I want to register and revoke OAuth clients so that integrations can be onboarded without redeploying.

**Acceptance criteria**

- POST /api/oauth/clients creates a client, returns the plaintext secret exactly once and stores only the bcrypt hash.
- GET /api/oauth/clients never returns secrets.
- POST /api/oauth/clients/{id}/rotate-secret issues a new secret and invalidates the old one.
- Deactivating a client causes its client_credentials grant to return 401 invalid_client.
- All endpoints require ADMIN.

**Endpoints:** `POST /api/oauth/clients, GET /api/oauth/clients, PATCH /api/oauth/clients/{id}, POST /api/oauth/clients/{id}/rotate-secret`  
**Priority:** Medium · **Points:** 5 · **Depends on:** DOJO-32 · **Labels:** oauth,admin

## EPIC-9 — Media, Uploads & Attachments

_As a course author I want to attach files and video to courses so that learners get complete material._

**Priority:** Medium · **Labels:** media,uploads

**Definition of done**

- Upload endpoint with type/size validation.
- Attachments linked to courses and chapters.
- YouTube URLs resolved to metadata.

### DOJO-34 — File upload endpoint

> As a course author I want to upload images and documents so that courses have cover art and materials.

**Acceptance criteria**

- POST /api/upload accepts multipart/form-data with a single file field.
- Allowed types are png, jpeg, webp and pdf; anything else returns 415 UNSUPPORTED_MEDIA_TYPE.
- Files larger than 5 MB return 413 PAYLOAD_TOO_LARGE.
- A successful upload returns 201 with id, url, filename, mimeType and size.
- Requires ADMIN and the write scope.

**Endpoints:** `POST /api/upload`  
**Priority:** Medium · **Points:** 5 · **Depends on:** DOJO-32 · **Labels:** uploads,media

### DOJO-35 — Course and chapter attachments

> As a learner I want downloadable materials so that I can follow along offline.

**Acceptance criteria**

- POST /api/courses/{courseId}/attachments links an uploaded file to a course.
- GET returns attachments for the course; paid attachments follow the same access rules as paid chapters.
- DELETE removes the link and requires ADMIN.
- An attachment referencing an unknown upload id returns 400 UPLOAD_NOT_FOUND.
- Attachments expose name, url, size and createdAt.

**Endpoints:** `POST /api/courses/{courseId}/attachments, GET /api/courses/{courseId}/attachments, DELETE /api/attachments/{id}`  
**Priority:** Medium · **Points:** 3 · **Depends on:** DOJO-34 · **Labels:** attachments,media

### DOJO-36 — YouTube video metadata

> As a course author I want a pasted YouTube URL validated and enriched so that chapter video data is reliable.

**Acceptance criteria**

- POST /api/youtube-videos accepts a url, extracts the video id and returns title, duration and thumbnail.
- Unsupported or malformed URLs return 400 INVALID_YOUTUBE_URL.
- Supported forms include youtube.com/watch?v=, youtu.be/ and /embed/.
- The resolved video id is stored on the chapter so the raw URL format does not matter downstream.
- An unreachable upstream returns 502 UPSTREAM_UNAVAILABLE without failing the whole chapter update.

**Endpoints:** `POST /api/youtube-videos`  
**Priority:** Low · **Points:** 5 · **Depends on:** DOJO-3 · **Labels:** media,integration

## EPIC-10 — Platform Quality & Observability

_As an engineer I want consistent API contracts and operational visibility so that the service is testable and supportable._

**Priority:** High · **Labels:** platform,quality

**Definition of done**

- Uniform pagination envelope and error schema.
- Health endpoint, request correlation ids, audit log.
- OpenAPI spec kept in sync automatically.

### DOJO-37 — Uniform pagination envelope

> As an API consumer I want every list endpoint to look the same so that I can write one generic client.

**Acceptance criteria**

- All list endpoints return {data, meta:{page, limit, total, totalPages, hasNext, hasPrev}}.
- page defaults to 1 and limit to 20 with a maximum of 100.
- Non-numeric, zero or negative page and limit values return 400 with a field-level message.
- A page beyond the last returns 200 with an empty data array, not 404.
- The OpenAPI spec defines a reusable PaginationMeta schema.

**Endpoints:** `GET /api/courses, GET /api/posts, GET /api/purchases, GET /api/admin/users`  
**Priority:** High · **Points:** 5 · **Depends on:** — · **Labels:** platform,contract

### DOJO-38 — Standardised error schema

> As an API consumer I want machine-readable errors so that I can branch on error codes instead of parsing strings.

**Acceptance criteria**

- Every error returns {error:{code, message, details?}} with an HTTP status matching the code.
- Zod validation failures produce code=VALIDATION_ERROR and a details array of {path, message}.
- AuthError keeps its current status mapping but adopts the new body shape.
- Unhandled exceptions return 500 INTERNAL_ERROR without leaking stack traces.
- Every documented error code appears in the OpenAPI spec.

**Endpoints:** `cross-cutting`  
**Priority:** High · **Points:** 5 · **Depends on:** — · **Labels:** platform,contract

### DOJO-39 — Health and readiness endpoint

> As an operator I want a health endpoint so that deployments and monitors can verify the service.

**Acceptance criteria**

- GET /api/health returns 200 with status, uptime, version and timestamp and requires no authentication.
- The proxy allowlists /api/health so no token is needed.
- The endpoint reports mock store record counts so a reset is observable in tests.
- Response time is asserted under 100 ms in the test suite.

**Endpoints:** `GET /api/health`  
**Priority:** High · **Points:** 2 · **Depends on:** — · **Labels:** platform,ops

### DOJO-40 — Request correlation and structured logging

> As an engineer I want request ids in logs and responses so that I can trace a single call end to end.

**Acceptance criteria**

- Every response carries an X-Request-Id header, echoing an inbound one when present and generating a UUID otherwise.
- Each request logs method, path, status, duration and requestId as one JSON line.
- Error responses include the requestId in the error body.
- Authorization headers and passwords are never logged.

**Endpoints:** `cross-cutting, src/proxy.ts`  
**Priority:** Medium · **Points:** 3 · **Depends on:** DOJO-38 · **Labels:** platform,observability

### DOJO-41 — Audit log for privileged actions

> As a compliance owner I want privileged actions recorded so that changes are attributable.

**Acceptance criteria**

- Role changes, user deactivation, course delete, refund and promo code creation write an audit entry with actorId, action, targetId and timestamp.
- GET /api/admin/audit-log is ADMIN-only, paginated and filterable by action and actorId.
- Audit entries are append-only; no update or delete endpoint exists.
- Entries survive for the lifetime of the process and this limitation is documented.

**Endpoints:** `GET /api/admin/audit-log`  
**Priority:** Medium · **Points:** 5 · **Depends on:** DOJO-24 · **Labels:** platform,compliance

### DOJO-42 — Idempotent purchase requests

> As a client developer I want retry-safe writes so that a network retry does not double-charge a learner.

**Acceptance criteria**

- POST /api/courses/{courseId}/purchase honours an Idempotency-Key header.
- Repeating a request with the same key and body returns the original 201 response and creates nothing new.
- Reusing a key with a different body returns 409 IDEMPOTENCY_KEY_REUSED.
- Keys are retained for 24 hours.
- Requests without the header behave exactly as today.

**Endpoints:** `POST /api/courses/{courseId}/purchase`  
**Priority:** Low · **Points:** 5 · **Depends on:** DOJO-6 · **Labels:** platform,reliability

### DOJO-43 — Keep the OpenAPI spec in sync

> As a maintainer I want spec drift caught automatically so that the docs never lie.

**Acceptance criteria**

- A test enumerates every route.ts file and asserts a matching path and method exist in openapi.json.
- A route present in the spec but absent in the code also fails the test.
- The test names the offending path and method in its failure message.
- The check runs as part of npm test and is documented in CLAUDE.md.
- All endpoints added by this backlog are covered by the check.

**Endpoints:** `src/app/api/docs/openapi.json, tests/`  
**Priority:** High · **Points:** 3 · **Depends on:** — · **Labels:** platform,docs,testing
