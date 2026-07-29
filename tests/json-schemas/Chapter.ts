import { z } from 'zod';

// Per EPIC-1 (Chapters & Curriculum Management, Confluence) DOJO-1 acceptance
// criteria: response items expose id, title, description, position,
// isPublished, isFree, videoUrl.
export const Chapter = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  position: z.number().int(),
  isPublished: z.boolean(),
  isFree: z.boolean(),
  videoUrl: z.string().nullable(),
});
