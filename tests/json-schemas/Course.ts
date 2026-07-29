import { z } from 'zod';

// Matches the toScalar() shape returned by src/lib/db.ts createCourse,
// i.e. a course row with no relations (categories/chapters/_count) attached.
export const Course = z.object({
  id: z.string(),
  title: z.string(),
  slug: z.string(),
  description: z.string().nullable(),
  imageUrl: z.string().nullable(),
  price: z.number().nullable(),
  isPublished: z.boolean(),
  outcomes: z.string().nullable(),
  requirements: z.string().nullable(),
  authorName: z.string().nullable(),
  authorRole: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
